import { fileURLToPath } from "node:url";

import { createDiskAssets } from "./disk-assets";
import { handleRequest, type SiteEnv } from "./site";

// Runs the site's request handler in Bun, with ASSETS serving public/ from disk
// the way the Wolkie server serves the built client files. The page renderer
// stands in for TanStack Start: a 404 page, or 406 when the request doesn't
// accept HTML.

export const env: SiteEnv = {
  ASSETS: createDiskAssets(fileURLToPath(new URL("../public/", import.meta.url))),
};

export const renderPage = async (request: Request) =>
  /(^|,)\s*(\*\/\*|text\/html)/.test(request.headers.get("Accept") || "*/*")
    ? new Response("<!DOCTYPE html><title>404: This page could not be found.</title>", {
        status: 404,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      })
    : Response.json({ error: "Only HTML requests are supported here" }, { status: 406 });

export function site(path: string | Request, init?: RequestInit) {
  const request =
    path instanceof Request ? path : new Request(new URL(path, "https://www.nonobench.com"), init);
  return handleRequest(request, env, renderPage);
}
