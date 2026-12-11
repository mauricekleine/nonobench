import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";

// Records the commit a build comes from at /api/deploy.json, so deploy:verify
// can check what production runs. Wolkie sets WOLKIE_COMMIT_SHA and Workers
// Builds sets WORKERS_CI_COMMIT_SHA. Only a full SHA is taken: a Workers Builds
// run without a commit (a deploy hook or a manual build) sets the branch name
// there, and then HEAD of its clean clone is the commit. A platform build is
// never dirty, even when its install or build steps touch tracked files. A
// local build records whether the checkout had uncommitted changes.
const fullSha = /^[0-9a-f]{40}$/;

/**
 * @param {Record<string, string | undefined>} env
 * @param {(...args: string[]) => string} git
 */
export function deployStamp(env, git) {
  const builds = [env.WOLKIE_COMMIT_SHA, env.WORKERS_CI_COMMIT_SHA].filter(Boolean);
  const sha = builds.find((value) => fullSha.test(value ?? "")) ?? git("rev-parse", "HEAD");
  if (!fullSha.test(sha)) throw new Error("build commit is not a full SHA");
  const dirty = builds.length === 0 && git("status", "--porcelain", "--", ".") !== "";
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
