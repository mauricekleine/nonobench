import { expect, test } from "bun:test";

import { AssetUnavailableError, bindAssets, cachedAsset } from "./assets";

const json = (data: unknown) => new Response(JSON.stringify(data));

test("concurrent callers share one load and a failed load is retried", async () => {
  let fetches = 0;
  bindAssets({
    fetch: async () =>
      ++fetches === 1 ? new Response("down", { status: 500 }) : json({ value: fetches }),
  });
  const load = cachedAsset("/shared.json", (data: { value: number }) => data.value);

  await expect(load()).rejects.toBeInstanceOf(AssetUnavailableError);
  expect(await Promise.all([load(), load()])).toEqual([2, 2]);
  expect(fetches).toBe(2);
});
