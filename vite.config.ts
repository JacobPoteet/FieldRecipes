import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The client builds to dist/client, which the server serves. In dev, Vite
// serves it on 5183 and forwards /api to the server on FIELD_RECIPES_API_PORT, which
// tools/dev.ts sets. The maps ship with the app, so an error report names our
// source (src/server/faults.ts).
export default defineConfig({
  plugins: [react()],
  root: "src/client",
  build: { outDir: "../../dist/client", emptyOutDir: true, sourcemap: "hidden" },
  server: {
    port: 5183,
    strictPort: true,
    host: "127.0.0.1",
    // The browser's own Host goes along, which the server checks.
    proxy: { "/api/": { target: `http://127.0.0.1:${process.env.FIELD_RECIPES_API_PORT ?? 3100}`, changeOrigin: false } },
  },
});
