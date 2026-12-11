import handler, { createServerEntry } from "@tanstack/react-start/server-entry";

import { createDiskAssets } from "@/server/disk-assets";
import { publicRequest } from "@/server/public-request";
import { handleRequest, type SiteEnv } from "@/server/site";

// The server entry: the site as a Bun server. It reads the built client files
// from dist/client, relative to the working directory, which Wolkie sets to
// visualizer/. The dev server reads public/ instead, so the API serves the
// current exports (including dev:local's) without a build.

const env: SiteEnv = { ASSETS: createDiskAssets(import.meta.env.DEV ? "public" : "dist/client") };

const site = createServerEntry({
  fetch(request) {
    return handleRequest(request, env, (pageRequest) => handler.fetch(pageRequest));
  },
});

// Running the built dist/server/server.js with Bun serves this default
// export on HOST and PORT, which Wolkie sets. The prerender imports it and
// calls fetch directly.
export default {
  development: false,
  hostname: process.env.HOST ?? "0.0.0.0",
  port: Number(process.env.PORT ?? 3000),
  fetch: (request: Request) => site.fetch(publicRequest(request)),
};
