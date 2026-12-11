import { expect, test } from "bun:test";

import { deployStamp } from "./stamp-deploy.mjs";

const head = "1".repeat(40);
const built = "2".repeat(40);

// A git stub: HEAD is `head`, and the checkout is dirty when `changes` is set.
const git =
  (changes = "") =>
  (...args) => {
    if (args[0] === "rev-parse") return head;
    if (args[0] === "status") return changes;
    throw new Error(`unexpected git ${args.join(" ")}`);
  };

test("a Wolkie build stamps its commit and is never dirty", () => {
  expect(deployStamp({ WOLKIE_COMMIT_SHA: built }, git(" M visualizer/bun.lock"))).toEqual({
    sha: built,
    dirty: false,
  });
});

test("a Workers Builds build stamps its commit and is never dirty", () => {
  expect(deployStamp({ WORKERS_CI_COMMIT_SHA: built }, git(" M bun.lock"))).toEqual({
    sha: built,
    dirty: false,
  });
});

test("a platform build without a commit SHA stamps HEAD of its clone", () => {
  expect(deployStamp({ WORKERS_CI_COMMIT_SHA: "main" }, git(" M bun.lock"))).toEqual({
    sha: head,
    dirty: false,
  });
});

test("a local build stamps HEAD and records uncommitted changes", () => {
  expect(deployStamp({}, git())).toEqual({ sha: head, dirty: false });
  expect(deployStamp({}, git(" M app/server.ts"))).toEqual({ sha: head, dirty: true });
});

test("a HEAD that is not a full SHA fails the build", () => {
  expect(() => deployStamp({}, () => "")).toThrow("build commit is not a full SHA");
});
