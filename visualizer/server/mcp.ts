import { createMcpHandler, INVALID_REQUEST, readRequestBody } from "@modelcontextprotocol/server";

import { SITE_URL } from "@/lib/data";
import { createMcpServer } from "@/lib/mcp";

const site = new URL(SITE_URL);
const allowedSiteOrigins = new Set([
  site.origin,
  `${site.protocol}//${site.hostname.replace(/^www\./, "")}`,
]);
export const MCP_MAX_REQUEST_BODY_SIZE = 64 * 1024; // Covers 20 model IDs or a 20x20 grid plus JSON-RPC metadata with headroom.
const handler = createMcpHandler(createMcpServer, {
  maxRequestBodySize: MCP_MAX_REQUEST_BODY_SIZE,
});

function allowedOrigin(origin: string) {
  if (allowedSiteOrigins.has(origin)) return true;
  try {
    const url = new URL(origin);
    return (
      url.origin === origin &&
      url.protocol === "http:" &&
      (url.hostname === "localhost" || url.hostname === "127.0.0.1")
    );
  } catch {
    return false;
  }
}

function validateOrigin(request: Request) {
  const origin = request.headers.get("Origin");
  if (origin && !allowedOrigin(origin)) return new Response(null, { status: 403 });
}

function withCors(response: Response, request: Request) {
  const origin = request.headers.get("Origin");
  if (origin && allowedOrigin(origin)) {
    response.headers.set("Access-Control-Allow-Origin", origin);
  }
  response.headers.append("Vary", "Origin");
  return response;
}

// One call has a bounded response, but a batch does not: each call in it
// adds a full result to the same response. Only the 2025-03-26 protocol has
// batches. An unreadable or oversized body is left for the handler to answer.
async function isBatch(request: Request) {
  const body = await readRequestBody(request.clone(), MCP_MAX_REQUEST_BODY_SIZE).catch(() => null);
  return body?.tooLarge === false && body.text.trimStart().startsWith("[");
}

const batchRejected = () =>
  Response.json(
    {
      jsonrpc: "2.0",
      id: null,
      error: {
        code: INVALID_REQUEST,
        message: "Batches are not supported. Send one message per request.",
      },
    },
    { status: 400 },
  );

// Stateless Streamable HTTP: every POST gets a fresh server; GET and DELETE
// (SSE streams and sessions) are not offered.
export async function handleMcp(request: Request) {
  const rejected = validateOrigin(request);
  if (rejected) return withCors(rejected, request);
  if (request.method === "POST") {
    return withCors(
      (await isBatch(request)) ? batchRejected() : await handler.fetch(request),
      request,
    );
  }
  if (request.method === "OPTIONS") {
    return withCors(
      new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Methods": "POST, OPTIONS",
          "Access-Control-Allow-Headers":
            "Content-Type, MCP-Protocol-Version, Mcp-Method, Mcp-Name, Mcp-Session-Id, Last-Event-ID",
          "Access-Control-Max-Age": "3600",
        },
      }),
      request,
    );
  }
  return withCors(new Response(null, { status: 405, headers: { Allow: "POST" } }), request);
}
