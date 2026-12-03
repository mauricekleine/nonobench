import {
  compareModels,
  findPuzzle,
  getLeaderboard,
  getModel,
  getPuzzle,
  getVariants,
  listFamilies,
  listProviders,
  listPuzzles,
  listRuns,
  RESULTS_TIMESTAMP,
  SIZES,
} from "@/lib/data";
import { parseApiFilters, validateFilters } from "@/lib/leaderboard";
import { checkClues } from "@/lib/nonogram";
import { getModelPuzzles, getPuzzleResults } from "@/lib/puzzle-results-server";

// The read-only REST API under /api/v1. Every handler gets the request and
// the decoded path parameters.

type Params = Record<string, string>;

// JSON error bodies for the REST API.
export function apiError(status: number, message: string) {
  return Response.json({ error: message }, { status });
}

// POST bodies are tiny: 20 model ids or a 20x20 grid fit in well under 1 KiB.
const MAX_REQUEST_BODY_SIZE = 8 * 1024;

const BODY_TOO_LARGE = () =>
  apiError(413, `Request body exceeds ${MAX_REQUEST_BODY_SIZE / 1024} KiB.`);

// Reads a JSON body of at most MAX_REQUEST_BODY_SIZE bytes. Returns a 413
// Response when it is larger, and undefined when it is not valid JSON.
async function readJsonBody(request: Request): Promise<unknown> {
  if (Number(request.headers.get("Content-Length")) > MAX_REQUEST_BODY_SIZE)
    return BODY_TOO_LARGE();
  if (!request.body) return undefined;
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  const reader = request.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_REQUEST_BODY_SIZE) {
      await reader.cancel();
      return BODY_TOO_LARGE();
    }
    text += decoder.decode(value, { stream: true });
  }
  try {
    return JSON.parse(text + decoder.decode());
  } catch {
    return undefined;
  }
}

const leaderboardVariants = () =>
  getVariants().map((model) => ({
    ...model,
    family: model.family ?? model.model,
    effort: model.effort ?? "none",
    provider: model.provider ?? "",
  }));

export function health() {
  return Response.json({ status: "ok", resultsUpdatedAt: RESULTS_TIMESTAMP });
}

export function leaderboard(request: Request) {
  const { filters, error } = parseApiFilters(new URL(request.url).searchParams);
  const invalid = error ?? validateFilters(leaderboardVariants(), filters, SIZES);
  if (invalid) return apiError(400, invalid);
  return Response.json({
    updatedAt: RESULTS_TIMESTAMP,
    size: filters.size ?? "all",
    models: getLeaderboard(filters.size, filters),
  });
}

export function providers() {
  return Response.json({ providers: listProviders() });
}

export function families() {
  return Response.json({ families: listFamilies() });
}

export async function compare(request: Request) {
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;
  if (body === undefined) return apiError(400, "Expected JSON body with a models array.");
  const names = (body as { models?: unknown })?.models;
  if (
    !Array.isArray(names) ||
    names.length < 2 ||
    names.length > 20 ||
    names.some((name) => typeof name !== "string" || !name.trim())
  ) {
    return apiError(400, "models must be an array of 2–20 non-empty model IDs or family names.");
  }
  const models = compareModels(names as string[]);
  const missing = names.filter((_, index) => !models[index]);
  return missing.length
    ? apiError(
        400,
        `Unknown model or family: ${missing.join(", ")}. Use /api/v1/families for names.`,
      )
    : Response.json({ models });
}

export function model(_request: Request, { model }: Params) {
  const data = getModel(model);
  return data
    ? Response.json(data)
    : apiError(404, `Unknown model "${model}". See /api/v1/leaderboard for model names.`);
}

export async function modelPuzzles(_request: Request, { model }: Params) {
  const outcome = await getModelPuzzles(model);
  return "error" in outcome ? apiError(outcome.status, outcome.error) : Response.json(outcome.data);
}

export function puzzles(request: Request) {
  const size = new URL(request.url).searchParams.get("size") ?? undefined;
  if (size && !SIZES.includes(size))
    return apiError(400, `Unknown size "${size}". Use one of: ${SIZES.join(", ")}.`);
  return Response.json({ puzzles: listPuzzles(size) });
}

export function puzzle(request: Request, { id }: Params) {
  const includeSolution = new URL(request.url).searchParams.get("include_solution") === "true";
  const data = getPuzzle(id, includeSolution);
  return data ? Response.json(data) : apiError(404, `Unknown puzzle "${id}".`);
}

export async function checkPuzzle(request: Request, { id }: Params) {
  const found = findPuzzle(id);
  if (!found) return apiError(404, `Unknown puzzle "${id}".`);
  const body = (await readJsonBody(request)) as { grid?: unknown } | Response | undefined;
  if (body instanceof Response) return body;
  if (typeof body?.grid !== "string") return apiError(400, 'Send JSON like {"grid": "0110..."}.');
  return Response.json(checkClues(found.puzzle, body.grid.replace(/\s/g, "")));
}

export async function puzzleResults(request: Request, { id }: Params) {
  const outcome = await getPuzzleResults(id, new URL(request.url).searchParams);
  return "error" in outcome ? apiError(outcome.status, outcome.error) : Response.json(outcome.data);
}

export async function runs(request: Request) {
  const params = new URL(request.url).searchParams;
  const number = (key: string) => (params.has(key) ? Number(params.get(key)) : undefined);
  const limit = number("limit");
  const offset = number("offset");
  if ([limit, offset].some((value) => value !== undefined && !Number.isInteger(value))) {
    return apiError(400, "limit and offset must be integers.");
  }
  return Response.json(
    await listRuns({
      model: params.get("model") ?? undefined,
      puzzleId: params.get("puzzle") ?? undefined,
      size: params.get("size") ?? undefined,
      includeOutput: params.get("include_output") === "true",
      limit,
      offset,
    }),
  );
}
