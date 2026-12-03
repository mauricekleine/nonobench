import type { Puzzle } from "../visualizer/components/puzzles";
import { checkClues, type ClueCheck } from "../visualizer/lib/nonogram";
import { parseSolution } from "./parse-solution";
import type { AnswerFormat } from "./sizes";

type MissingAnswer =
  | { answerIssue: "wrong-size"; answerCells: number }
  | { answerIssue: "no-solution-claimed" | "empty" | "no-grid"; answerCells?: never };

export type AnswerAssessment =
  | { grid: string; check: ClueCheck; missing: null }
  | { grid: null; check: null; missing: MissingAnswer };

export function assessAnswer(
  puzzle: Puzzle,
  rawOutput: string | null,
  format: AnswerFormat,
): AnswerAssessment {
  const { width, height } = puzzle;
  const cells = width * height;
  const solution = parseStructured(rawOutput ?? "");
  const text = typeof solution === "string" ? solution : (rawOutput ?? "");
  const gaveUp = Array.isArray(solution)
    ? solution.length === 0 || (solution.length === 1 && String(solution[0]).trim() === "0")
    : /^\s*0\s*$/.test(text);
  if (gaveUp) return { grid: null, check: null, missing: { answerIssue: "no-solution-claimed" } };

  if (Array.isArray(solution) && solution.every((row) => typeof row === "string"))
    return assessStructuredRows(puzzle, solution);

  const grid = format === "rows" ? extractRowText(text, width, height) : parseSolution(text, cells);
  if (grid?.length === cells) return { grid, check: checkClues(puzzle, grid), missing: null };
  const missing: MissingAnswer = grid
    ? { answerIssue: "wrong-size", answerCells: grid.length }
    : { answerIssue: text.trim() ? "no-grid" : "empty" };
  return { grid: null, check: null, missing };
}

function assessStructuredRows(puzzle: Puzzle, rows: string[]): AnswerAssessment {
  const clean = rows.map((row) => row.replace(/\s/g, ""));
  const rowPattern = new RegExp(`^[01]{${puzzle.width}}$`);
  const grid = clean.join("");
  if (clean.length === puzzle.height && clean.every((row) => rowPattern.test(row)))
    return { grid, check: checkClues(puzzle, grid), missing: null };

  // A malformed row array can't become a grid even if its cell count is right.
  const answerCells = grid.replace(/[^01]/g, "").length;
  return { grid: null, check: null, missing: { answerIssue: "wrong-size", answerCells } };
}

// Structured-output runs store the JSON response; decode it so escapes such as
// "\n" between rows become real whitespace. Legacy free-text runs are not JSON.
function parseStructured(rawOutput: string): unknown {
  try {
    const parsed: unknown = JSON.parse(rawOutput);
    if (parsed && typeof parsed === "object" && "solution" in parsed) return parsed.solution;
  } catch {
    // Not JSON: grade the raw text.
  }
  return undefined;
}

function extractRowText(text: string, width: number, height: number): string | null {
  const cells = width * height;
  // Row format in text: the answer that ends last wins, whether it is a block
  // of rows or a single flat string. Earlier grids are drafts.
  const block = lastRowBlock(text, width, height);
  const flat = [...text.matchAll(new RegExp(`(?<![01])[01]{${cells}}(?![01])`, "g"))].at(-1);
  const flatEnd = flat ? (flat.index ?? 0) + flat[0].length : -1;
  if (block && block.end >= flatEnd) return block.grid;
  if (flat) return flat[0];
  const fallback = parseSolution(text, cells);
  return fallback && fallback.length !== cells ? fallback : null;
}

// Row-format answers: the last run of exactly `height` consecutive lines that
// each hold `width` cells. Spaces and separators between cells are tolerated.
function lastRowBlock(
  text: string,
  width: number,
  height: number,
): { grid: string; end: number } | null {
  const rowPattern = new RegExp(`^[01]{${width}}$`);
  let block: string[] = [];
  let last: { grid: string; end: number } | null = null;
  let offset = 0;
  for (const line of [...text.split(/(?<=\n)/), ""]) {
    const cells = line.replace(/[\s,|"'[\]]/g, "");
    if (line && rowPattern.test(cells)) {
      block.push(cells);
    } else {
      if (block.length === height) last = { grid: block.join(""), end: offset };
      block = [];
    }
    offset += line.length;
  }
  return last;
}
