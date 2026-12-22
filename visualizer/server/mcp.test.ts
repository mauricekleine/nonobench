import { afterEach, expect, spyOn, test } from "bun:test";
import {
  CLIENT_CAPABILITIES_META_KEY,
  CLIENT_INFO_META_KEY,
  Client,
  PROTOCOL_VERSION_META_KEY,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";

import { MCP_MAX_TOOL_INPUT_ELEMENTS } from "@/lib/mcp";
import { listPuzzles } from "@/lib/data";
import { webMcpPuzzleResults } from "@/lib/webmcp-puzzle-results";

import { MCP_MAX_REQUEST_BODY_SIZE } from "./mcp";
import { site } from "./test-site";

const url = new URL("http://localhost:3000/mcp");
const clients: Client[] = [];

afterEach(async () => {
  await Promise.all(clients.splice(0).map((client) => client.close()));
});

function request(body: unknown, headers: Record<string, string> = {}) {
  return new Request(url, {
    method: "POST",
    headers: {
      Host: url.host,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

function modernRequest(id: number, method: string, params: Record<string, unknown> = {}) {
  return {
    jsonrpc: "2.0",
    id,
    method,
    params: {
      ...params,
      _meta: {
        [PROTOCOL_VERSION_META_KEY]: "2026-07-28",
        [CLIENT_INFO_META_KEY]: { name: "test", version: "1.0.0" },
        [CLIENT_CAPABILITIES_META_KEY]: {},
      },
    },
  };
}

async function connect(modern: boolean, methods: string[], contentTypes: string[] = []) {
  const transport = new StreamableHTTPClientTransport(url, {
    fetch: async (input, init) => {
      const headers = new Headers(init?.headers);
      headers.set("Host", url.host);
      const req = new Request(input, { ...init, headers });
      let method: string | undefined;
      if (req.method === "POST") {
        const body = await req.clone().json();
        method = body.method;
        methods.push(body.method);
      }
      const response = await site(req);
      if (method === "initialize") contentTypes.push(response.headers.get("Content-Type") ?? "");
      return response;
    },
  });
  const client = new Client(
    { name: "nonobench-test", version: "1.0.0" },
    modern ? { versionNegotiation: { mode: { pin: "2026-07-28" } } } : {},
  );
  clients.push(client);
  await client.connect(transport);
  return client;
}

test("2026 client discovers without initialize, lists the stable catalog and calls each tool family", async () => {
  const methods: string[] = [];
  const client = await connect(true, methods);
  expect(client.getProtocolEra()).toBe("modern");
  expect(client.getServerCapabilities()?.tools?.listChanged).toBe(false);
  expect(methods[0]).toBe("server/discover");
  expect(methods).not.toContain("initialize");
  const listed = await client.listTools();
  expect(listed.tools.map((tool) => tool.name)).toEqual([
    "get_leaderboard",
    "list_providers",
    "list_families",
    "compare_models",
    "get_model_results",
    "list_puzzles",
    "get_puzzle",
    "check_solution",
    "get_puzzle_results",
    "get_model_puzzles",
    "list_runs",
  ]);
  expect(listed.ttlMs).toBe(3_600_000);
  expect(listed.cacheScope).toBe("public");
  expect(
    listed.tools.every(
      (tool) =>
        tool.annotations?.readOnlyHint === true && tool.annotations?.openWorldHint === false,
    ),
  ).toBe(true);
  expect(
    listed.tools.every(
      (tool) =>
        tool.outputSchema?.type === "object" &&
        Object.keys(tool.outputSchema.properties ?? {}).length > 0,
    ),
  ).toBe(true);
  const undescribed = listed.tools.flatMap((tool) =>
    Object.entries(tool.inputSchema.properties ?? {})
      .filter(([, schema]) => !(schema as { description?: string }).description)
      .map(([name]) => `${tool.name}.${name}`),
  );
  expect(undescribed).toEqual([]);
  const puzzleTool = listed.tools.find((tool) => tool.name === "get_puzzle_results");
  expect(puzzleTool?.inputSchema).toMatchObject({
    additionalProperties: false,
    properties: { version: { type: "string" }, min_correct: { type: "integer", minimum: 0 } },
  });
  expect(puzzleTool?.inputSchema.properties).not.toHaveProperty("size");
  expect(puzzleTool?.outputSchema).toMatchObject({
    properties: {
      runs: {
        items: {
          properties: {
            harness: { description: expect.any(String) },
            providerName: { description: expect.any(String) },
            quantization: { description: expect.any(String) },
            generationId: { description: expect.any(String) },
          },
        },
      },
    },
  });
  const call = async (name: string, args: Record<string, unknown>) => {
    const answer = await client.callTool({ name, arguments: args });
    expect(answer.isError).not.toBe(true);
    expect(answer.content[0]?.type).toBe("text");
    const parsed = JSON.parse((answer.content[0] as { text: string }).text);
    expect(answer.structuredContent).toEqual(parsed);
    return parsed;
  };
  const leaderboard = await call("get_leaderboard", { size: "5x5" });
  expect(leaderboard.models.length).toBeGreaterThan(0);
  const { providers } = await call("list_providers", {});
  expect(providers.length).toBeGreaterThan(0);
  const { families } = await call("list_families", {});
  expect(families.length).toBeGreaterThan(0);
  const model = leaderboard.models[0].model;
  await call("compare_models", { models: [model, model] });
  await call("get_model_results", { model });
  const { puzzles } = await call("list_puzzles", { size: "5x5" });
  const id = puzzles[0].id;
  await call("get_puzzle", { id });
  await call("check_solution", { id, grid: "0".repeat(25) });
  await call("get_puzzle_results", { id });
  await call("get_model_puzzles", { model });
  await call("list_runs", { limit: 1 });
});

test("modern header mismatch and unknown method are rejected by the SDK", async () => {
  const mismatch = await site(
    request(modernRequest(1, "tools/list"), {
      "MCP-Protocol-Version": "2026-07-28",
      "Mcp-Method": "tools/call",
    }),
  );
  expect(mismatch.status).toBe(400);
  expect((await mismatch.json()).error.code).toBe(-32020);
  const unknown = await site(
    request(modernRequest(2, "unknown/method"), {
      "MCP-Protocol-Version": "2026-07-28",
      "Mcp-Method": "unknown/method",
    }),
  );
  expect(unknown.status).toBe(404);
  expect((await unknown.json()).error.code).toBe(-32601);
});

test("MCP calls enforce input and body limits while normal calls succeed", async () => {
  const client = await connect(true, []);
  const tooManyKeys = Object.fromEntries(
    Array.from({ length: MCP_MAX_TOOL_INPUT_ELEMENTS + 1 }, (_, index) => [`extra_${index}`, true]),
  );
  const rejectedCall = await client.callTool({
    name: "list_providers",
    arguments: tooManyKeys,
  });
  expect(rejectedCall.isError).toBe(true);

  const normalCall = await client.callTool({ name: "list_providers", arguments: {} });
  expect(normalCall.isError).not.toBe(true);
  expect(normalCall.structuredContent).toHaveProperty("providers");

  const oversized = request(
    modernRequest(90, "tools/call", {
      name: "get_model_results",
      arguments: { model: "x".repeat(MCP_MAX_REQUEST_BODY_SIZE) },
    }),
    { "MCP-Protocol-Version": "2026-07-28", "Mcp-Method": "tools/call" },
  );
  const response = await site(oversized);
  expect(response.status).toBe(413);
});

test("a batch is rejected before any call in it runs", async () => {
  const call = (id: number) => ({
    jsonrpc: "2.0",
    id,
    method: "tools/call",
    params: { name: "list_providers", arguments: {} },
  });
  const single = await site(request(call(1)));
  expect(single.status).toBe(200);

  for (const batch of [[call(1)], [call(1), call(2)], []]) {
    const response = await site(request(batch));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      jsonrpc: "2.0",
      id: null,
      error: { code: -32600, message: expect.stringContaining("one message per request") },
    });
  }
});

test("Origin and browser preflight are restricted to allowed sites", async () => {
  const body = modernRequest(3, "server/discover");
  const modernHeaders = { "MCP-Protocol-Version": "2026-07-28", "Mcp-Method": "server/discover" };
  const denied = await site(request(body, { ...modernHeaders, Origin: "https://evil.example" }));
  expect(denied.status).toBe(403);
  expect(denied.headers.get("Vary")).toContain("Origin");
  expect(denied.headers.get("Access-Control-Allow-Origin")).toBeNull();
  expect(
    (await site(request(body, { ...modernHeaders, Origin: "http://localhost.evil.example" })))
      .status,
  ).toBe(403);
  for (const origin of [
    undefined,
    "https://www.nonobench.com",
    "https://nonobench.com",
    "http://localhost:4123",
    "http://127.0.0.1:4123",
  ]) {
    const response = await site(
      request(body, { ...modernHeaders, ...(origin ? { Origin: origin } : {}) }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe(origin ?? null);
    expect(response.headers.get("Vary")).toContain("Origin");
  }
  const preflight = await site(
    new Request(url, {
      method: "OPTIONS",
      headers: { Host: url.host, Origin: "https://nonobench.com" },
    }),
  );
  expect(preflight.status).toBe(204);
  expect(preflight.headers.get("Access-Control-Allow-Headers")).toContain("Mcp-Method");
  expect(preflight.headers.get("Access-Control-Allow-Headers")).toContain("Mcp-Name");
  expect(preflight.headers.get("Access-Control-Allow-Origin")).toBe("https://nonobench.com");
  expect(preflight.headers.get("Vary")).toContain("Origin");
  expect(
    (
      await site(
        new Request(url, {
          method: "OPTIONS",
          headers: { Host: url.host, Origin: "https://evil.example" },
        }),
      )
    ).status,
  ).toBe(403);
});

test("2025 initialize still connects to the same endpoint", async () => {
  const methods: string[] = [];
  const contentTypes: string[] = [];
  const client = await connect(false, methods, contentTypes);
  expect(client.getProtocolEra()).toBe("legacy");
  expect(client.getServerCapabilities()?.tools?.listChanged).toBe(false);
  expect(methods[0]).toBe("initialize");
  expect(contentTypes[0]).toStartWith("text/event-stream");
  expect((await client.listTools()).tools).toHaveLength(11);
});

const standardPuzzle = listPuzzles("5x5")[0].id;
const hardPuzzle = listPuzzles("20x20")[0].id;

test.each([
  ["2026", true],
  ["2025", false],
] as const)("%s MCP and REST return the same puzzle and model outcomes", async (_, modern) => {
  const client = await connect(modern, []);
  const call = (name: string, args: Record<string, unknown>) =>
    client.callTool({ name, arguments: args });
  const outcomes = async (
    id: string,
    filters: Record<string, string | boolean | number | undefined>,
  ) => {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(filters))
      if (value !== undefined) search.set(key, String(value));
    const rest = await site(`/api/v1/puzzles/${id}/results?${search}`);
    expect(rest.status).toBe(200);
    const body = await rest.json();
    const mcp = await call("get_puzzle_results", { id, ...filters });
    expect(mcp.isError).not.toBe(true);
    const structured = mcp.structuredContent as { attempts?: number } | undefined;
    expect({ filters, attempts: structured?.attempts }).toEqual({
      filters,
      attempts: body.attempts,
    });
    expect(mcp.structuredContent).toEqual(body);
    expect(JSON.parse((mcp.content[0] as { text: string }).text)).toEqual(body);
    return body;
  };

  const all = await outcomes(standardPuzzle, {});
  expect(all.attempts).toBeGreaterThan(0);
  for (const filters of [
    { version: "1.0" },
    { min_correct: 25 },
    { provider: " openai, anthropic " },
    { family: "gpt-6-sol" },
    { effort: "best" },
    { effort: "high" },
    { reasoning: false },
    { open_weights: true },
    { version: "1.0,1.2", reasoning: true, open_weights: false, min_correct: 1 },
  ]) {
    const subset = await outcomes(standardPuzzle, filters);
    expect(subset.attempts).toBeGreaterThan(0);
    expect(subset.attempts).toBeLessThan(all.attempts);
  }
  expect(
    await outcomes(standardPuzzle, { provider: " , ", family: "", version: ",", effort: " " }),
  ).toEqual(all);
  expect(await outcomes(standardPuzzle, { include_answers: false, min_correct: 0 })).toEqual(all);
  const withAnswers = await outcomes(standardPuzzle, { include_answers: true });
  expect(withAnswers.runs.some((run: { answer: string | null }) => run.answer === null)).toBe(true);
  expect(
    withAnswers.runs.some((run: { answer: string | null }) => typeof run.answer === "string"),
  ).toBe(true);
  const withoutAnswers = withAnswers.runs.map(({ answer, ...run }: { answer: string | null }) => {
    expect(answer).toBeDefined();
    return run;
  });
  expect(all.runs).toEqual(withoutAnswers);

  expect((await outcomes(hardPuzzle, { effort: "best", min_correct: 1 })).attempts).toBeGreaterThan(
    0,
  );
  expect(await outcomes(hardPuzzle, { min_correct: 11 })).toMatchObject({
    attempts: 0,
    solved: 0,
    runs: [],
  });

  for (const model of ["claude-opus-5.5-high", "gpt-6-sol-high"]) {
    const rest = await site(`/api/v1/models/${model}/puzzles`);
    expect(rest.status).toBe(200);
    const body = await rest.json();
    const mcp = await call("get_model_puzzles", { model });
    expect(mcp.structuredContent).toEqual(body);
    expect(JSON.parse((mcp.content[0] as { text: string }).text)).toEqual(body);
  }
});

test("puzzle outcome tools explicitly reject unknown entities and unsupported input", async () => {
  const client = await connect(true, []);
  for (const [arguments_, message] of [
    [{ id: "unknown" }, "Unknown puzzle"],
    [{ id: standardPuzzle, version: "9.9" }, "Unknown version"],
    [{ id: standardPuzzle, provider: "unknown" }, "Unknown provider"],
    [{ id: standardPuzzle, family: "unknown" }, "Unknown family"],
    [{ id: standardPuzzle, effort: "unknown" }, "Unknown effort"],
    [{ id: standardPuzzle, min_correct: -1 }, "min_correct"],
    [{ id: standardPuzzle, min_correct: 0.5 }, "min_correct"],
    [{ id: standardPuzzle, min_correct: Number.MAX_SAFE_INTEGER + 1 }, "min_correct"],
    [{ id: standardPuzzle, reasoning: "false" }, "reasoning"],
    [{ id: standardPuzzle, include_answers: "true" }, "include_answers"],
    [{ id: standardPuzzle, size: "5x5" }, "size"],
    [{ id: standardPuzzle, minCorrect: 25 }, "minCorrect"],
  ] as const) {
    const result = await client.callTool({ name: "get_puzzle_results", arguments: arguments_ });
    expect(result.isError).toBe(true);
    expect(result.content[0]).toMatchObject({ text: expect.stringContaining(message) });
  }
  const unknown = await client.callTool({
    name: "get_model_puzzles",
    arguments: { model: "unknown" },
  });
  expect(unknown.isError).toBe(true);
  expect(unknown.content[0]).toMatchObject({ text: 'Unknown model "unknown".' });
});

test("the WebMCP puzzle tool advertises effective filters and forwards them to REST", async () => {
  const input = {
    id: standardPuzzle,
    provider: "openai,anthropic",
    family: "gpt-6-sol",
    version: "1.2",
    effort: "best",
    reasoning: true,
    open_weights: false,
    min_correct: 1,
    include_answers: true,
  };
  expect(Object.keys(webMcpPuzzleResults.inputSchema.properties ?? {}).sort()).toEqual(
    Object.keys(input).sort(),
  );
  expect(webMcpPuzzleResults.inputSchema).toMatchObject({
    required: ["id"],
    additionalProperties: false,
    properties: { min_correct: { type: "integer", minimum: 0 } },
  });
  const path = `/api/v1/puzzles/${standardPuzzle}/results`;
  const expected = await (
    await site(
      `${path}?provider=openai%2Canthropic&family=gpt-6-sol&version=1.2&effort=best&reasoning=true&open_weights=false&min_correct=1&include_answers=true`,
    )
  ).json();
  expect(expected.attempts).toBeGreaterThan(0);

  const browserFetch = spyOn(globalThis, "fetch").mockImplementation(
    Object.assign((request: RequestInfo | URL) => site(String(request)), {
      preconnect: fetch.preconnect,
    }),
  );
  try {
    const result = await webMcpPuzzleResults.execute(input);
    expect(result.isError).toBeUndefined();
    expect(JSON.parse(result.content[0].text)).toEqual(expected);
    const forwarded = new URL(String(browserFetch.mock.calls[0][0]), url);
    expect(forwarded.pathname).toBe(path);
    const { id, ...filters } = input;
    expect(Object.fromEntries(forwarded.searchParams)).toEqual(
      Object.fromEntries(Object.entries(filters).map(([key, value]) => [key, String(value)])),
    );

    const invalid = await webMcpPuzzleResults.execute({ id, size: "5x5" });
    expect(invalid.isError).toBe(true);
    expect(invalid.content[0].text).toContain("size");
    expect(browserFetch).toHaveBeenCalledTimes(1);
    const unknown = await webMcpPuzzleResults.execute({ id: "unknown" });
    expect(unknown.isError).toBe(true);
    expect(JSON.parse(unknown.content[0].text)).toEqual({ error: 'Unknown puzzle "unknown".' });
  } finally {
    browserFetch.mockRestore();
  }
});

test("GET and DELETE stay method not allowed", async () => {
  for (const method of ["GET", "DELETE"]) {
    const response = await site(
      new Request(url, { method, headers: { Origin: "https://www.nonobench.com" } }),
    );
    expect(response.status).toBe(405);
    expect(response.headers.get("Allow")).toBe("POST");
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("https://www.nonobench.com");
    expect(response.headers.get("Vary")).toContain("Origin");
  }
});

test("server card advertises 2026 without change notifications", async () => {
  const card = await (await site("/.well-known/mcp/server-card.json")).json();
  expect(card.protocolVersion).toBe("2026-07-28");
  expect(card.capabilities.tools.listChanged).toBe(false);
});

// Output schemas are enforced by the SDK, so a single field that doesn't match breaks the tool. Call every model and puzzle once.
test("every model and puzzle result matches the declared output schemas", async () => {
  const client = await connect(true, []);
  const call = async (name: string, args: Record<string, unknown>) => {
    const answer = await client.callTool({ name, arguments: args });
    expect({ name, args, error: answer.isError ? answer.content : undefined }).toEqual({
      name,
      args,
      error: undefined,
    });
    return answer.structuredContent as Record<string, unknown>;
  };
  for (const size of [undefined, "5x5", "10x10", "15x15", "20x20"])
    await call("get_leaderboard", size ? { size } : {});
  const { models } = (await call("get_leaderboard", {})) as { models: { model: string }[] };
  for (const { model } of models) {
    await call("get_model_results", { model });
    await call("get_model_puzzles", { model });
  }
  const { puzzles } = (await call("list_puzzles", {})) as {
    puzzles: { id: string; width: number; height: number }[];
  };
  for (const puzzle of puzzles) {
    await call("get_puzzle", { id: puzzle.id, include_solution: true });
    await call("get_puzzle_results", { id: puzzle.id, include_answers: true });
    await call("check_solution", { id: puzzle.id, grid: "0".repeat(puzzle.width * puzzle.height) });
  }
  await call("check_solution", { id: puzzles[0].id, grid: "01" });
  await call("list_runs", { limit: 500, include_output: true });
}, 60_000);
