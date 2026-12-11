import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";

// Records the commit a build comes from at /api/deploy.json, so deploy:verify
// can check what production runs. A Wolkie build takes the full SHA Wolkie
// sets in WOLKIE_COMMIT_SHA and is never dirty, even when its install or build
// steps touch tracked files. A local build stamps HEAD and records whether the
// checkout had uncommitted changes.
const fullSha = /^[0-9a-f]{40}$/;

/**
 * @param {Record<string, string | undefined>} env
 * @param {(...args: string[]) => string} git
 */
export function deployStamp(env, git) {
  const built = env.WOLKIE_COMMIT_SHA;
  const sha = built || git("rev-parse", "HEAD");
  if (!fullSha.test(sha)) throw new Error("build commit is not a full SHA");
  const dirty = !built && git("status", "--porcelain", "--", ".") !== "";
  return { sha, dirty };
}

if (import.meta.main) {
  const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
  const directory = new URL("../public/api/", import.meta.url);
  await mkdir(directory, { recursive: true });
  await writeFile(
    new URL("deploy.json", directory),
    `${JSON.stringify(deployStamp(process.env, git))}\n`,
  );
}
