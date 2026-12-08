import { afterAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createDiskAssets } from "./disk-assets";

// A built client directory: prerendered pages, a fingerprinted asset, data and
// the _headers file, next to a file it must never serve.
const base = mkdtempSync(join(tmpdir(), "nonobench-disk-assets-"));
afterAll(() => rmSync(base, { recursive: true, force: true }));
const root = join(base, "client");
const files: Record<string, string> = {
  "index.html": "<h1>home</h1>",
  "puzzles.html": "<h1>puzzles</h1>",
  "puzzles/overview.html": "<h1>overview</h1>",
  "assets/app-abc123.js": "console.log(1)",
  "results.json": '{"ok":true}',
  _headers: [
    "# comment",
    "/assets/*",
    "  Cache-Control: public, max-age=31536000, immutable",
    "/results.json",
    "  Cache-Control: no-store",
  ].join("\n"),
};
for (const [name, body] of Object.entries(files)) {
  mkdirSync(join(root, name, ".."), { recursive: true });
  writeFileSync(join(root, name), body);
}
writeFileSync(join(base, "secret.txt"), "outside");

const assets = createDiskAssets(root);
const get = (path: string, init?: RequestInit) =>
  assets.fetch(new Request(`https://www.nonobench.com${path}`, init));

test("pages answer at their clean URL", async () => {
  for (const [path, body] of [
    ["/", "<h1>home</h1>"],
    ["/puzzles", "<h1>puzzles</h1>"],
    ["/puzzles/overview", "<h1>overview</h1>"],
  ]) {
    const response = await get(path);
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toStartWith("text/html");
    expect(await response.text()).toBe(body);
  }
});

test("the .html form of a page redirects to its clean URL", async () => {
  for (const [path, location] of [
    ["/index.html", "https://www.nonobench.com/"],
    ["/puzzles.html?size=5x5", "https://www.nonobench.com/puzzles?size=5x5"],
    ["/puzzles/overview.html", "https://www.nonobench.com/puzzles/overview"],
  ]) {
    const response = await get(path);
    expect(response.status).toBe(307);
    expect(response.headers.get("Location")).toBe(location);
  }
});

test("the _headers rules apply on top of the default revalidation", async () => {
  const page = await get("/puzzles");
  expect(page.headers.get("Cache-Control")).toBe("public, max-age=0, must-revalidate");
  const asset = await get("/assets/app-abc123.js");
  expect(asset.headers.get("Cache-Control")).toBe("public, max-age=31536000, immutable");
  expect(asset.headers.get("Content-Type")).toStartWith("text/javascript");
  expect((await get("/results.json")).headers.get("Cache-Control")).toBe("no-store");
});

test("a matching ETag revalidates without a body", async () => {
  const first = await get("/results.json");
  const etag = first.headers.get("ETag");
  expect(etag).toMatch(/^"[0-9a-f]{32}"$/);
  const again = await get("/results.json", { headers: { "If-None-Match": `W/${etag}` } });
  expect(again.status).toBe(304);
  expect(await again.text()).toBe("");
  expect((await get("/results.json", { headers: { "If-None-Match": '"other"' } })).status).toBe(
    200,
  );
});

test("HEAD answers the headers without the body", async () => {
  const response = await get("/results.json", { method: "HEAD" });
  expect(response.status).toBe(200);
  expect(response.headers.get("Content-Length")).toBe(String(files["results.json"].length));
  expect(await response.text()).toBe("");
});

test("files answer other methods with 405, missing paths 404 for any method", async () => {
  expect((await get("/puzzles", { method: "POST" })).status).toBe(405);
  expect((await get("/puzzles.html", { method: "DELETE" })).status).toBe(405);
  expect((await get("/register", { method: "POST" })).status).toBe(404);
  expect((await get("/nope")).status).toBe(404);
});

test("nothing outside the directory, and not the _headers file, is served", async () => {
  for (const path of [
    "/_headers",
    "/../secret.txt",
    "/%2e%2e/secret.txt",
    "/..%2fsecret.txt",
    "/assets/..%5c..%5csecret.txt",
    "/%00",
    "/%E0%A4%A",
  ]) {
    expect((await get(path)).status).toBe(404);
  }
});
