import { defineConfig } from "vite";

// The Electron main process with the server and every dependency inside, as one
// file, so the installer ships no node_modules. dist/desktop/main.mjs sits two
// folders below the root as its source does, so both find dist/client the same way.
export default defineConfig({
  build: {
    ssr: true,
    outDir: "dist/desktop",
    emptyOutDir: true,
    target: "node24",
    minify: false,
    sourcemap: true,
    rollupOptions: {
      input: "src/desktop/main.ts",
      external: ["electron"],
      output: { format: "es", entryFileNames: "main.mjs" },
    },
  },
  ssr: { noExternal: true, target: "node" },
});
