import { strict as assert } from "node:assert";

// Serves the built site the way Wolkie runs it and requests what the health
// check cannot see: host handling, static assets and the data files. Run
// `bun run build` first.

process.chdir(new URL("..", import.meta.url).pathname);
const { default: entry } = await import(new URL("../dist/server/server.js", import.meta.url).href);
const server = Bun.serve({ ...entry, hostname: "127.0.0.1", port: 0 });

const get = (path: string, host = "www.nonobench.com") =>
  fetch(new URL(path, server.url), {
    redirect: "manual",
    headers: { "X-Forwarded-Host": host },
  });

try {
  const page = await get("/puzzles");
  assert.equal(page.status, 200);
  assert.equal(page.headers.get("X-Robots-Tag"), null, "production pages must be indexable");

  const script = (await page.text()).match(/\/assets\/[\w.-]+\.js/)?.[0];
  assert(script, "the page loads no script");
  assert.equal((await get(script)).status, 200);

  const bare = await get("/puzzles", "nonobench.com");
  assert.equal(bare.status, 200);
  assert.equal(bare.headers.get("Location"), null);
  assert.equal(bare.headers.get("X-Robots-Tag"), "noindex");

  const slash = await get("/puzzles/?puzzle=3", "nonobench.com");
  assert.equal(slash.status, 308);
  assert.equal(slash.headers.get("Location"), "https://nonobench.com/puzzles?puzzle=3");

  const runs = await get("/api/v1/runs?limit=1");
  assert.equal(runs.status, 200);
  assert.equal((await runs.json()).runs.length, 1);

  const stamp = await get("/api/deploy.json");
  assert.match((await stamp.json()).sha, /^[0-9a-f]{40}$/);
  console.log("The built server answers pages, assets, redirects, data and the deploy stamp.");
} finally {
  await server.stop(true);
}
