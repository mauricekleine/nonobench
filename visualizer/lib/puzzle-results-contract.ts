import { z } from "zod";

import { VERSIONS } from "./leaderboard";

export const puzzleResultsInput = z.strictObject({
  id: z.string().describe("Puzzle id from list_puzzles"),
  provider: z.string().optional().describe("Comma-separated provider ids; empty means all"),
  family: z.string().optional().describe("Comma-separated family ids; empty means all"),
  version: z
    .string()
    .optional()
    .describe(`Comma-separated benchmark versions (${VERSIONS.join(", ")}); empty means all`),
  effort: z
    .string()
    .optional()
    .describe("best, all (default), or one effort level; empty means all")
    .meta({ default: "all" }),
  reasoning: z
    .boolean()
    .optional()
    .describe("Only reasoning (true) or non-reasoning (false) variants"),
  open_weights: z
    .boolean()
    .optional()
    .describe("Only verified open-weight (true) or closed (false) models"),
  min_correct: z
    .int()
    .min(0)
    .optional()
    .describe("Minimum puzzles solved in the puzzle's tier (Standard or Hard); default 0")
    .meta({ default: 0 }),
  include_answers: z
    .boolean()
    .optional()
    .describe("Include parsed answer grids; default false")
    .meta({ default: false }),
});

export function puzzleResultsSearch(filters: Omit<z.input<typeof puzzleResultsInput>, "id">) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(filters))
    if (value !== undefined) search.set(key, String(value));
  return search;
}

const runDetails = {
  correct: z.boolean(),
  status: z.enum(["success", "timeout"]),
  cost: z.number(),
  durationMs: z.number(),
};

export const puzzleResultsOutput = z.object({
  updatedAt: z.iso.datetime(),
  puzzleId: z.string(),
  index: z.int(),
  size: z.string(),
  attempts: z.int(),
  solved: z.int(),
  runs: z.array(
    z.object({
      model: z.string(),
      displayName: z.string(),
      family: z.string(),
      effort: z.string().nullable(),
      provider: z.string().nullable(),
      ...runDetails,
      tokens: z.int(),
      answer: z
        .string()
        .nullable()
        .optional()
        .describe("Present only when include_answers is true"),
      answerIssue: z
        .enum(["no-solution-claimed", "empty", "no-grid", "wrong-size"])
        .optional()
        .describe("Present when no usable answer grid was extracted"),
      answerCells: z.int().optional().describe("Cell count for a wrong-size answer, when known"),
      harness: z.string().optional().describe("Benchmark harness version used for the run"),
      providerName: z
        .string()
        .nullable()
        .optional()
        .describe("Serving provider reported by OpenRouter, when known"),
      quantization: z
        .string()
        .nullable()
        .optional()
        .describe("Serving endpoint's quantization, when known"),
      generationId: z
        .string()
        .nullable()
        .optional()
        .describe("OpenRouter generation ID, when recorded"),
    }),
  ),
});

export const modelPuzzlesOutput = z.object({
  model: z.string(),
  displayName: z.string(),
  solved: z.int(),
  attempted: z.int(),
  puzzles: z.array(
    z.object({
      id: z.string(),
      index: z.int(),
      size: z.string(),
      solveRate: z.number(),
      state: z.enum(["solved", "wrong", "cut-off", "not-run"]),
      correct: runDetails.correct.optional(),
      status: runDetails.status.optional(),
      cost: runDetails.cost.optional(),
      durationMs: runDetails.durationMs.optional(),
    }),
  ),
});
