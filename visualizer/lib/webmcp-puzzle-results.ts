import { z } from "zod";

import { puzzleResultsInput, puzzleResultsSearch } from "./puzzle-results-contract";

export const webMcpPuzzleResults = {
  name: "get_puzzle_results",
  description: "Per-model outcomes for a puzzle, optionally including parsed grids.",
  inputSchema: z.toJSONSchema(puzzleResultsInput, { io: "input" }),
  annotations: { readOnlyHint: true },
  async execute(input: Record<string, unknown>) {
    const parsed = puzzleResultsInput.safeParse(input);
    if (!parsed.success) {
      return {
        content: [{ type: "text" as const, text: z.prettifyError(parsed.error) }],
        isError: true,
      };
    }
    const { id, ...filters } = parsed.data;
    const response = await fetch(
      `/api/v1/puzzles/${encodeURIComponent(id)}/results?${puzzleResultsSearch(filters)}`,
    );
    return {
      content: [{ type: "text" as const, text: JSON.stringify(await response.json(), null, 2) }],
      ...(!response.ok ? { isError: true } : {}),
    };
  },
};
