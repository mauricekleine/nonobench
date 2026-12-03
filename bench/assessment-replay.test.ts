import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PUZZLES } from "../visualizer/components/puzzles";
import { getPuzzleId } from "./db";

const hardPuzzles = PUZZLES.filter((puzzle) => puzzle.width === 20);
const model = "assessment-replay-fixture";
const fixtures = [
  { format: "flat", correct: true },
  { format: "rows", correct: true },
  { format: null, correct: true },
  { format: "rows", correct: false, issue: "no-solution-claimed", reason: "gave-up" },
  { format: "rows", correct: false, issue: "no-grid", reason: "cut-off", finish: "length" },
  { format: "rows", correct: false, reason: "timed-out", status: "timeout" },
] as const;

test.each(["flat", "rows"])(
  "replay uses stored formats with the environment set to %s",
  async (setting) => {
    const dir = mkdtempSync(join(tmpdir(), "nonobench-assessment-"));
    const dbPath = join(dir, "results.db");
    const registryPath = join(dir, "local-models.json");
    const summaryPath = join(dir, "results.json");
    const rawPath = join(dir, "results-raw.json");
    const puzzlePath = join(dir, "puzzle-results.json");
    writeFileSync(registryPath, JSON.stringify({ [model]: { baseURL: "http://127.0.0.1:9/v1" } }));

    const run = (script: string) => {
      const proc = Bun.spawnSync({
        cmd: ["bun", "run", script],
        cwd: import.meta.dir,
        env: {
          ...process.env,
          NONOBENCH_ANSWER_FORMAT: setting,
          NONOBENCH_DB: dbPath,
          NONOBENCH_LOCAL_MODELS_JSON: registryPath,
          NONOBENCH_RESULTS_JSON: summaryPath,
          NONOBENCH_RESULTS_RAW_JSON: rawPath,
          NONOBENCH_PUZZLE_RESULTS_JSON: puzzlePath,
        },
        stderr: "pipe",
      });
      return { exit: proc.exitCode, output: proc.stdout.toString(), error: proc.stderr.toString() };
    };

    try {
      const db = new Database(dbPath);
      db.exec(`CREATE TABLE runs (
      model TEXT, puzzle_id TEXT, size TEXT, timestamp TEXT, correct INTEGER, status TEXT,
      duration_ms REAL, tokens INTEGER, cost REAL, error_message TEXT, raw_input TEXT,
      raw_output TEXT, reasoning INTEGER, answer_format TEXT, finish_reason TEXT
    )`);
      const cases = fixtures.map((fixture, index) => {
        const puzzle = hardPuzzles[index]!;
        const id = getPuzzleId(puzzle);
        const grid = puzzle.solution.replace(/\s/g, "");
        const status = "status" in fixture ? fixture.status : "success";
        const finish = "finish" in fixture ? fixture.finish : null;
        let output: string;
        if ("issue" in fixture) {
          output = fixture.reason === "gave-up" ? '{"solution":["0"]}' : "I am still solving";
        } else if (status === "timeout") {
          output = grid;
        } else if (fixture.format === "rows") {
          // The row parser picks the later row block. The flat parser picks the draft token.
          output = `${"0".repeat(grid.length)}\n\nFinal:\n${grid.match(/.{20}/g)!.join("\n")}`;
        } else {
          // Flat output permits arbitrary whitespace. The row parser rejects this shape.
          output = `${grid.slice(0, 19)}\n${grid.slice(19)}`;
        }
        db.run(
          "INSERT INTO runs VALUES (?, ?, '20x20', '2026-10-01', ?, ?, 1, 1, 0, NULL, NULL, ?, 0, ?, ?)",
          [model, id, Number(fixture.correct), status, output, fixture.format, finish],
        );
        return { fixture, id, grid, status, finish, index };
      });
      db.close();

      const verify = async (rows: typeof cases) => {
        const exported = run("export.ts");
        expect(exported.error).toBe("");
        expect(exported.exit).toBe(0);
        const summary = await Bun.file(summaryPath).json();
        const raw = await Bun.file(rawPath).json();
        const explorer = await Bun.file(puzzlePath).json();
        const dashboardRuns = summary.hardMode.models[0].runs;
        for (const { id, fixture, grid, status, finish, index } of rows) {
          expect(raw.runs.find((run: { puzzleId: string }) => run.puzzleId === id)).toMatchObject({
            correct: fixture.correct,
            answerFormat: fixture.format ?? "flat",
            finishReason: finish,
            status,
          });
          expect(dashboardRuns).toContainEqual(
            fixture.correct
              ? { puzzle: index + 1, outcome: "solved" }
              : {
                  puzzle: index + 1,
                  outcome: "no-grid",
                  reason: "reason" in fixture && fixture.reason,
                },
          );
          const answer = explorer.puzzles.find((puzzle: { id: string }) => puzzle.id === id)
            .runs[0];
          expect(answer).toMatchObject({
            correct: fixture.correct,
            answer: fixture.correct ? grid : null,
            status,
          });
          expect(answer.answerIssue).toBe("issue" in fixture ? fixture.issue : undefined);
        }
        expect(run("regrade.ts")).toEqual({
          exit: 0,
          output: `Regraded ${rows.length} rows: 0 upgrades, 0 downgrades, 0 unknown puzzles.\n`,
          error: "",
        });
      };

      await verify(cases);

      const legacy = cases.filter(({ fixture }) => fixture.format === null);
      const legacyDb = new Database(dbPath);
      legacyDb.exec(
        "DELETE FROM runs WHERE answer_format IS NOT NULL; ALTER TABLE runs DROP COLUMN answer_format",
      );
      legacyDb.close();
      await verify(legacy);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
);
