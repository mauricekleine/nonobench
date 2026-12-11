import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

// `vite build` builds the site as a Bun server, with app/server.ts as the
// server entry, for Wolkie.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  plugins: [
    tanstackStart({
      srcDirectory: "app",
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
});
