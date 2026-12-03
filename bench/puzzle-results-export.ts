import { fileURLToPath } from "node:url";
import { PUZZLES } from "../visualizer/components/puzzles";
import { parseClues } from "../visualizer/lib/nonogram";
import { getPuzzleId, openExportDb, optionalRunColumn, recordedAnswerFormat } from "./db";
import { assessAnswer, type AnswerAssessment } from "./grade";
import { solveByLines } from "./line-solver";
import { MULTIPLE_SOLUTION_PUZZLE_NUMBERS } from "./puzzles-check";

type PuzzleRunRow = {
  model: string;
  puzzle_id: string;
  status: "success" | "timeout";
  raw_output: string | null;
  tokens: number;
  cost: number;
  duration_ms: number;
  output_mode: string | null;
  answer_format: string | null;
  provider_name: string | null;
  quantization: string | null;
  generation_id: string | null;
};

type PuzzleResultRun = {
  model: string;
  status: "success" | "timeout";
  correct: boolean;
  answer: string | null;
  // Why there is no overlayable answer (absent when `answer` is set).
  answerIssue?: NonNullable<AnswerAssessment["missing"]>["answerIssue"];
  // Cells in the extracted grid when it has the wrong size.
  answerCells?: number;
  tokens: number;
  cost: number;
  durationMs: number;
  harness: "v1.0" | "v1.2";
  providerName: string | null;
  quantization: string | null;
  generationId: string | null;
};

type PuzzleResult = {
  id: string;
  index: number;
  size: string;
  width: number;
  height: number;
  multipleSolutions: boolean;
  lineSolvable: boolean;
  attempts: number;
  solved: number;
  solveRate: number;
  runs: PuzzleResultRun[];
};

type PuzzleResults = {
  timestamp: string;
  puzzles: PuzzleResult[];
};

/** Write the model-by-puzzle view consumed by the puzzle explorer. */
export async function writePuzzleResultsExport(): Promise<void> {
  const db = openExportDb();
  if (!db) throw new Error("Database does not exist");

  try {
    const optionalColumn = optionalRunColumn(db);
    const rows = db
      .query<PuzzleRunRow, []>(
        `SELECT model, puzzle_id, status, raw_output, tokens, cost, duration_ms, ${optionalColumn("output_mode")}, ${optionalColumn("answer_format")}, ${optionalColumn("provider_name")}, ${optionalColumn("quantization")}, ${optionalColumn("generation_id")} FROM runs WHERE status IN ('success', 'timeout') ORDER BY model, puzzle_id`,
      )
      .all();
    const rowsByPuzzleId = new Map<string, PuzzleRunRow[]>();
    for (const row of rows) {
      const puzzleRows = rowsByPuzzleId.get(row.puzzle_id) ?? [];
      puzzleRows.push(row);
      rowsByPuzzleId.set(row.puzzle_id, puzzleRows);
    }

    const multipleSolutionNumbers = new Set<number>(MULTIPLE_SOLUTION_PUZZLE_NUMBERS);
    const puzzles = PUZZLES.map((puzzle, index): PuzzleResult => {
      const id = getPuzzleId(puzzle);
      const clues = parseClues(puzzle);
      const lineSolvable = solveByLines(
        puzzle.width,
        puzzle.height,
        clues.rows,
        clues.columns,
      ).solved;
      const runs = (rowsByPuzzleId.get(id) ?? []).map((row): PuzzleResultRun => {
        const assessment =
          row.status === "success"
            ? assessAnswer(puzzle, row.raw_output, recordedAnswerFormat(row.answer_format))
            : null;
        return {
          model: row.model,
          status: row.status,
          correct: assessment?.check?.correct ?? false,
          answer: assessment?.grid ?? null,
          ...assessment?.missing,
          tokens: row.tokens,
          cost: row.cost,
          durationMs: row.duration_ms,
          harness: row.output_mode === null ? "v1.0" : "v1.2",
          providerName: row.provider_name,
          quantization: row.quantization,
          generationId: row.generation_id,
        };
      });
      const solved = runs.reduce((count, run) => count + Number(run.correct), 0);

      return {
        id,
        index,
        size: `${puzzle.width}x${puzzle.height}`,
        width: puzzle.width,
        height: puzzle.height,
        multipleSolutions: multipleSolutionNumbers.has(index + 1),
        lineSolvable,
        attempts: runs.length,
        solved,
        solveRate: runs.length === 0 ? 0 : solved / runs.length,
        runs,
      };
    });

    const output: PuzzleResults = { timestamp: new Date().toISOString(), puzzles };
    const outputPath =
      process.env.NONOBENCH_PUZZLE_RESULTS_JSON ??
      fileURLToPath(new URL("../visualizer/public/puzzle-results.json", import.meta.url));
    await Bun.write(outputPath, JSON.stringify(output, null, 2));
    console.log(`\nExported ${rows.length} per-puzzle runs to: ${outputPath}`);
  } finally {
    db.close();
  }
}
