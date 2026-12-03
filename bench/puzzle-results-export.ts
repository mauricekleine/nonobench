import { PUZZLES } from "../visualizer/components/puzzles";
import { parseClues } from "../visualizer/lib/nonogram";
import { getPuzzleId } from "./db";
import type { AnswerAssessment } from "./grade";
import { solveByLines } from "./line-solver";
import { MULTIPLE_SOLUTION_PUZZLE_NUMBERS } from "./puzzles-check";

type PuzzleRunRow = {
  model: string;
  puzzle_id: string;
  status: "success" | "timeout";
  assessment: AnswerAssessment | null;
  tokens: number;
  cost: number;
  duration_ms: number;
  output_mode: string | null;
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

export function buildPuzzleResults(rows: PuzzleRunRow[], timestamp: string): PuzzleResults {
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
      return {
        model: row.model,
        status: row.status,
        correct: row.assessment?.check?.correct ?? false,
        answer: row.assessment?.grid ?? null,
        ...row.assessment?.missing,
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

  return { timestamp, puzzles };
}
