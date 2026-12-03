import type { z } from "zod";

import { cachedAsset } from "./assets";
import { findPuzzle, getModel, getVariants, RESULTS_TIMESTAMP, SIZES } from "./data";
import { applyFilters, filtersForPuzzle, parseApiFilters, validateFilters } from "./leaderboard";
import { runState, type PuzzleExport } from "./puzzle-insights";
import type { modelPuzzlesOutput, puzzleResultsOutput } from "./puzzle-results-contract";

const loadPuzzleResults = cachedAsset<PuzzleExport>("/puzzle-results.json");

type QueryResult<T> = { data: T } | { error: string; status: 400 | 404 };

export async function getPuzzleResults(
  id: string,
  search: URLSearchParams,
): Promise<QueryResult<z.infer<typeof puzzleResultsOutput>>> {
  if (!findPuzzle(id)) return { status: 404, error: `Unknown puzzle "${id}".` };
  if (search.has("size"))
    return { status: 400, error: "A puzzle has one size; omit the size filter." };
  const variants = getVariants();
  const filterable = variants.map((model) => ({
    ...model,
    family: model.family ?? model.model,
    effort: model.effort ?? "none",
    provider: model.provider ?? "",
  }));
  const { filters, error } = parseApiFilters(search);
  const invalid = error ?? validateFilters(filterable, filters, SIZES);
  if (invalid) return { status: 400, error: invalid };
  const includeAnswers = search.get("include_answers");
  if (includeAnswers !== null && includeAnswers !== "true" && includeAnswers !== "false") {
    return { status: 400, error: 'Invalid include_answers. Use "true" or "false".' };
  }

  const puzzle = (await loadPuzzleResults()).puzzles.find((entry) => entry.id === id);
  if (!puzzle) return { status: 404, error: `No results for puzzle "${id}".` };
  const selected = new Set(
    applyFilters(filterable, filtersForPuzzle(filters, puzzle.size)).map((model) => model.model),
  );
  const metadata = new Map(variants.map((model) => [model.model, model]));
  const runs = puzzle.runs
    .filter((run) => selected.has(run.model))
    .map((run) => {
      const model = metadata.get(run.model);
      return {
        model: run.model,
        displayName: model?.displayName ?? run.model,
        family: model?.family ?? run.model,
        effort: model?.effort ?? null,
        provider: model?.provider ?? null,
        status: run.status,
        correct: run.correct,
        tokens: run.tokens,
        cost: run.cost,
        durationMs: run.durationMs,
        answerIssue: run.answerIssue,
        answerCells: run.answerCells,
        harness: run.harness,
        providerName: run.providerName,
        quantization: run.quantization,
        generationId: run.generationId,
        ...(includeAnswers === "true" ? { answer: run.answer } : {}),
      };
    });
  return {
    data: {
      updatedAt: RESULTS_TIMESTAMP,
      puzzleId: id,
      index: puzzle.index,
      size: puzzle.size,
      attempts: runs.length,
      solved: runs.filter((run) => run.correct).length,
      runs,
    },
  };
}

export async function getModelPuzzles(
  model: string,
): Promise<QueryResult<z.infer<typeof modelPuzzlesOutput>>> {
  const metadata = getModel(model);
  if (!metadata) return { status: 404, error: `Unknown model "${model}".` };
  const puzzles = (await loadPuzzleResults()).puzzles.map((puzzle) => {
    const run = puzzle.runs.find((entry) => entry.model === model);
    return {
      id: puzzle.id,
      index: puzzle.index,
      size: puzzle.size,
      solveRate: puzzle.solveRate,
      state: runState(run),
      ...(run
        ? { correct: run.correct, status: run.status, cost: run.cost, durationMs: run.durationMs }
        : {}),
    };
  });
  return {
    data: {
      model,
      displayName: metadata.displayName,
      solved: puzzles.filter((puzzle) => puzzle.state === "solved").length,
      attempted: puzzles.filter((puzzle) => puzzle.state !== "not-run").length,
      puzzles,
    },
  };
}
