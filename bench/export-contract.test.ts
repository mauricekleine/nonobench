import { expect, spyOn, test } from "bun:test";
import { Database } from "bun:sqlite";
import fs, { copyFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { publishExports } from "./publish-exports";

test("temp export preserves committed fields and gives each variant one version", () => {
  const dir = mkdtempSync(join(tmpdir(), "nonobench-export-"));
  try {
    const dbPath = join(dir, "results.db");
    copyFileSync(join(import.meta.dir, "results.db"), dbPath);
    const paths = {
      results: join(dir, "results.json"),
      raw: join(dir, "results-raw.json"),
      puzzle: join(dir, "puzzle-results.json"),
    };
    const process = Bun.spawnSync({
      cmd: ["bun", "run", "export.ts"],
      cwd: import.meta.dir,
      env: {
        ...globalThis.process.env,
        NONOBENCH_DB: dbPath,
        NONOBENCH_RESULTS_JSON: paths.results,
        NONOBENCH_RESULTS_RAW_JSON: paths.raw,
        NONOBENCH_PUZZLE_RESULTS_JSON: paths.puzzle,
      },
      stdout: "ignore",
      stderr: "pipe",
    });
    expect(new TextDecoder().decode(process.stderr)).toBe("");
    expect(process.exitCode).toBe(0);

    const oldSummary = JSON.parse(
      readFileSync(join(import.meta.dir, "../visualizer/app/results.json"), "utf8"),
    );
    const oldRaw = JSON.parse(
      readFileSync(join(import.meta.dir, "../visualizer/public/results-raw.json"), "utf8"),
    );
    const summary = JSON.parse(readFileSync(paths.results, "utf8"));
    const raw = JSON.parse(readFileSync(paths.raw, "utf8"));
    const puzzle = JSON.parse(readFileSync(paths.puzzle, "utf8"));
    const oldPuzzle = JSON.parse(
      readFileSync(join(import.meta.dir, "../visualizer/public/puzzle-results.json"), "utf8"),
    );
    expect(puzzle.puzzles).toEqual(oldPuzzle.puzzles);
    expect([raw.timestamp, puzzle.timestamp]).toEqual([summary.timestamp, summary.timestamp]);

    // The checked-in exports must be exactly what the database produces
    // (apart from the timestamp), so commit them together with results.db.
    const additions = new Set([
      "harness",
      "version",
      "reasoningTokens",
      "finishReason",
      "providerName",
      "quantization",
      "generationId",
      "answerFormat",
    ]);
    let correctedRawRuns = 0;
    const compare = (before: any, after: any, path = "root") => {
      if (Array.isArray(before)) {
        expect(after.length).toBe(before.length);
        const key =
          path === "root.summary.models"
            ? (value: any) => value
            : path === "root.byModel"
              ? (value: any) => value.model
              : path === "root.chartData"
                ? (value: any) => `${value.model}\u0000${value.size}`
                : null;
        const left = key ? [...before].sort((a, b) => key(a).localeCompare(key(b))) : before;
        const right = key ? [...after].sort((a, b) => key(a).localeCompare(key(b))) : after;
        left.forEach((value, index) => compare(value, right[index], `${path}[${index}]`));
      } else if (before !== null && typeof before === "object") {
        for (const key of Object.keys(before)) compare(before[key], after[key], `${path}.${key}`);
        for (const key of Object.keys(after))
          if (!(key in before)) expect(additions.has(key)).toBe(true);
      } else if (path !== "root.timestamp") {
        if (/^root\.runs\[\d+\]\.correct$/.test(path) && before === false && after === true) {
          correctedRawRuns++;
          return;
        }
        if (
          /^root\.(?:byModel|chartData)\[\d+\]\.(?:overallCorrect|overallAccuracy|correct|accuracy|bySize\[\d+\]\.(?:correct|accuracy))$/.test(
            path,
          ) &&
          typeof before === "number" &&
          typeof after === "number" &&
          after >= before
        )
          return;
        expect(after).toEqual(before);
      }
    };
    compare(oldSummary, summary);
    compare(oldRaw, raw);
    expect(correctedRawRuns).toBe(0);

    const db = new Database(dbPath, { readonly: true, create: false });
    const first = new Map(
      db
        .query<{ model: string; first_run: string }, []>(
          "SELECT model, MIN(timestamp) AS first_run FROM runs GROUP BY model",
        )
        .all()
        .map((row) => [row.model, row.first_run]),
    );
    db.close();
    const expectedVersion = (model: string) => {
      const timestamp = first.get(model)!;
      return timestamp < "2026-02-01" ? "1.0" : timestamp < "2026-09-01" ? "1.1" : "1.2";
    };
    for (const model of summary.byModel) expect(model.version).toBe(expectedVersion(model.model));
    for (const run of raw.runs) {
      expect(run.version).toBe(expectedVersion(run.model));
      expect(run.reasoningTokens === null || typeof run.reasoningTokens === "number").toBe(true);
      expect(run.finishReason === null || typeof run.finishReason === "string").toBe(true);
      expect(["flat", "rows"]).toContain(run.answerFormat);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a late installation error restores prior exports and releases their staging directories", () => {
  const dir = fs.realpathSync(mkdtempSync(join(tmpdir(), "nonobench-publication-")));
  const source = join(dir, "results.db");
  const summary = join(dir, "summary");
  const raw = join(dir, "raw");
  const puzzles = join(dir, "puzzles");
  const files = [summary, raw, puzzles].map((path) => ({ path, document: { generation: 2 } }));
  try {
    fs.writeFileSync(source, "source");
    fs.writeFileSync(summary, "previous summary");
    fs.writeFileSync(puzzles, "previous puzzles");
    const rename = fs.renameSync;
    const fault = spyOn(fs, "renameSync").mockImplementation((source, target) => {
      if (target === puzzles) throw new Error("third destination unavailable");
      rename(source, target);
    });
    try {
      expect(() => publishExports(source, files)).toThrow("third destination unavailable");
    } finally {
      fault.mockRestore();
    }
    expect(fs.readFileSync(summary, "utf8")).toBe("previous summary");
    expect(fs.existsSync(raw)).toBe(false);
    expect(fs.readFileSync(puzzles, "utf8")).toBe("previous puzzles");
    expect(fs.readdirSync(dir).sort()).toEqual(["puzzles", "results.db", "summary"]);
    publishExports(source, files);
    for (const file of files)
      expect(JSON.parse(fs.readFileSync(file.path, "utf8"))).toEqual(file.document);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("export destinations cannot replace the database or its SQLite journals", () => {
  const dir = mkdtempSync(join(tmpdir(), "nonobench-export-destinations-"));
  try {
    const source = join(dir, "results.db");
    const writer = new Database(source);
    try {
      writer.run("PRAGMA journal_mode=WAL");
      writer.run("CREATE TABLE probe(value TEXT)");
      writer.run("INSERT INTO probe VALUES ('preserved')");
      const alias = join(dir, "journal-alias");
      fs.symlinkSync(source + "-wal", alias);
      for (const path of [source, source + "-wal", source + "-shm", source + "-journal", alias]) {
        expect(() => publishExports(source, [{ path, document: {} }])).toThrow(
          "points to a source database file",
        );
      }
      using reader = new Database(source, { readonly: true });
      expect(reader.query("SELECT value FROM probe").get()).toEqual({ value: "preserved" });
    } finally {
      writer.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("exports an old runs schema without migrating the source database", () => {
  const dir = mkdtempSync(join(tmpdir(), "nonobench-legacy-export-"));
  try {
    const dbPath = join(dir, "results.db");
    const db = new Database(dbPath);
    db.run(`CREATE TABLE runs(model TEXT, puzzle_id TEXT, size TEXT, timestamp TEXT, correct INTEGER,
      status TEXT, duration_ms INTEGER, tokens INTEGER, cost REAL, error_message TEXT)`);
    db.run("INSERT INTO runs VALUES (?, ?, '5x5', '2026-01-01', 0, 'success', 10, 2, 0, NULL)", [
      "gpt-6-astra-xhigh",
      "046ea1e67d21fb59",
    ]);
    db.close();
    const before = fs.readFileSync(dbPath);
    const paths = {
      summary: join(dir, "summary.json"),
      raw: join(dir, "raw.json"),
      puzzle: join(dir, "puzzle.json"),
    };
    const proc = Bun.spawnSync({
      cmd: ["bun", "run", "export.ts"],
      cwd: import.meta.dir,
      env: {
        ...process.env,
        NONOBENCH_DB: dbPath,
        NONOBENCH_RESULTS_JSON: paths.summary,
        NONOBENCH_RESULTS_RAW_JSON: paths.raw,
        NONOBENCH_PUZZLE_RESULTS_JSON: paths.puzzle,
      },
    });
    expect(new TextDecoder().decode(proc.stderr)).toBe("");
    expect(proc.exitCode).toBe(0);
    const summary = JSON.parse(fs.readFileSync(paths.summary, "utf8"));
    const raw = JSON.parse(fs.readFileSync(paths.raw, "utf8"));
    const puzzle = JSON.parse(fs.readFileSync(paths.puzzle, "utf8"));
    expect(raw.timestamp).toBe(summary.timestamp);
    expect(puzzle.timestamp).toBe(summary.timestamp);
    expect(summary.byModel[0].overallRuns).toBe(1);
    expect(raw.runs[0]).toMatchObject({
      model: "gpt-6-astra-xhigh",
      answerFormat: "flat",
      providerName: null,
    });
    expect(puzzle.puzzles[0].runs[0]).toMatchObject({
      model: raw.runs[0].model,
      harness: "v1.0",
      correct: raw.runs[0].correct,
    });
    expect(fs.readFileSync(dbPath).equals(before)).toBe(true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
