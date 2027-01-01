import { defineConfig } from "vitest/config";

// Separate from vite.config.ts so tests run from the repo root, not src/client.
export default defineConfig({
  // One test starts some 25 programs in turn, which takes longer than the usual
  // 5 seconds on a busy PC.
  test: { include: ["src/**/*.test.ts"], testTimeout: 30_000 },
});
