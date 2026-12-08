import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

// `vite build` builds the Cloudflare Worker; with NONOBENCH_TARGET=wolkie it
// builds the same site as a Bun server (app/server.wolkie.ts) for Wolkie. An
// environment variable rather than a mode, because the prerender's preview
// server loads this config again without the build's mode.
export default defineConfig(() => {
  const wolkie = process.env.NONOBENCH_TARGET === "wolkie";
  return {
    resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
    plugins: [
      wolkie ? [] : cloudflare({ viteEnvironment: { name: "ssr" } }),
      tanstackStart({
        srcDirectory: "app",
        server: wolkie ? { entry: "server.wolkie.ts" } : {},
        // Every page renders from the exported results, so each static route is
        // prerendered at build time and served as a static asset. The server
        // only renders on request for unknown paths (the 404 page).
        prerender: {
          enabled: true,
          autoSubfolderIndex: false,
          crawlLinks: false,
          failOnError: true,
        },
      }),
      react(),
      tailwindcss(),
    ],
  };
});
