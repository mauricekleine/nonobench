import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { resolve, sep } from "node:path";

import type { AssetFetcher } from "@/lib/assets";

// Serves a built client directory the way Workers static assets serve it, for
// the Bun server on Wolkie and for the tests: GET and HEAD only, `/` from
// index.html, `/page` from page.html with `/page.html` redirected to `/page`,
// the `_headers` rules applied, and ETag revalidation. Files never change
// while the server runs, so each one is hashed once.

const DEFAULT_CACHE_CONTROL = "public, max-age=0, must-revalidate";
const HIDDEN = new Set(["/_headers", "/.assetsignore"]);

type HeaderRule = { pattern: RegExp; headers: [string, string][] };

// The `_headers` subset the site uses: a path pattern with `*` splats on an
// unindented line, then indented `Name: value` lines.
export function parseHeaders(text: string): HeaderRule[] {
  const rules: HeaderRule[] = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    if (!/^\s/.test(line)) {
      const source = trimmed.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
      rules.push({ pattern: new RegExp(`^${source}$`), headers: [] });
      continue;
    }
    const colon = trimmed.indexOf(":");
    const rule = rules.at(-1);
    if (rule && colon > 0)
      rule.headers.push([trimmed.slice(0, colon).trim(), trimmed.slice(colon + 1).trim()]);
  }
  return rules;
}

function isFile(path: string) {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

export function createDiskAssets(directory: string): AssetFetcher {
  const root = resolve(directory);
  const headersFile = resolve(root, "_headers");
  const rules = isFile(headersFile) ? parseHeaders(readFileSync(headersFile, "utf8")) : [];
  const etags = new Map<string, string>();

  // A path inside the root, or undefined for anything that would leave it.
  const inside = (pathname: string) => {
    if (pathname.includes("\0") || pathname.includes("\\")) return undefined;
    const path = resolve(root, `.${pathname}`);
    return path.startsWith(root + sep) ? path : undefined;
  };

  const etag = (path: string) => {
    let tag = etags.get(path);
    if (!tag) {
      tag = `"${createHash("sha256").update(readFileSync(path)).digest("hex").slice(0, 32)}"`;
      etags.set(path, tag);
    }
    return tag;
  };

  const serve = (request: Request, path: string, pathname: string) => {
    const file = Bun.file(path);
    const headers = new Headers({ "Cache-Control": DEFAULT_CACHE_CONTROL, ETag: etag(path) });
    if (file.type) headers.set("Content-Type", file.type);
    for (const rule of rules) {
      if (rule.pattern.test(pathname))
        for (const [name, value] of rule.headers) headers.set(name, value);
    }
    const match = request.headers.get("If-None-Match");
    if (match?.split(",").some((tag) => tag.trim().replace(/^W\//, "") === headers.get("ETag")))
      return new Response(null, { status: 304, headers });
    headers.set("Content-Length", String(file.size));
    return new Response(request.method === "HEAD" ? null : file, { headers });
  };

  // The file a path answers with: `/` is index.html, `/page` is the file
  // itself or else page.html.
  const find = (pathname: string) => {
    if (HIDDEN.has(pathname)) return undefined;
    if (pathname === "/") return resolve(root, "index.html");
    const exact = inside(pathname);
    if (exact && isFile(exact)) return exact;
    return inside(`${pathname}.html`);
  };

  // Files answer GET and HEAD; anything else is 405, after the 404 for a
  // path with no file.
  const readable = (request: Request) => request.method === "GET" || request.method === "HEAD";
  const notFound = () => new Response("Not Found", { status: 404 });
  const notAllowed = () => new Response(null, { status: 405 });

  return {
    async fetch(input) {
      const request = input instanceof Request ? input : new Request(input);
      const url = new URL(request.url);
      let pathname: string;
      try {
        pathname = decodeURIComponent(url.pathname);
      } catch {
        return notFound();
      }

      // Page files answer at their clean URL; the .html form redirects there.
      if (pathname.endsWith(".html")) {
        const page = inside(pathname);
        if (!page || !isFile(page)) return notFound();
        if (!readable(request)) return notAllowed();
        const target = new URL(url);
        target.pathname = url.pathname.replace(/(\/index)?\.html$/, "") || "/";
        return new Response(null, { status: 307, headers: { Location: target.toString() } });
      }

      const path = find(pathname);
      if (!path || !isFile(path)) return notFound();
      if (!readable(request)) return notAllowed();
      return serve(request, path, pathname);
    },
  };
}
