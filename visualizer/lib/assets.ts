// The exported datasets in public/ are static assets. The server reads them
// through ASSETS (server/disk-assets.ts) and keeps each parsed dataset for the
// life of the process.

export type AssetFetcher = { fetch(input: Request | URL | string): Promise<Response> };

let assets: AssetFetcher | undefined;

export function bindAssets(binding: AssetFetcher) {
  assets = binding;
}

// The asset could not be read; the API answers 503 and the next call retries.
export class AssetUnavailableError extends Error {}

export async function readJsonAsset<T>(path: string): Promise<T> {
  if (!assets) throw new Error("The ASSETS binding is not configured.");
  const response = await assets.fetch(new URL(path, "https://assets.local"));
  if (!response.ok)
    throw new AssetUnavailableError(`Asset ${path} returned HTTP ${response.status}.`);
  return (await response.json()) as T;
}

// Loads once and shares the promise; a failed load is retried on the next call.
export function cachedAsset<T, R = T>(
  path: string,
  select: (data: T) => R = (data) => data as unknown as R,
) {
  let pending: Promise<R> | undefined;
  return () =>
    (pending ??= readJsonAsset<T>(path)
      .then(select)
      .catch((error) => {
        pending = undefined;
        throw error;
      }));
}
