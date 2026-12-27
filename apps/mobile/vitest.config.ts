import { defineConfig } from "vitest/config";

// Only the parts that don't draw anything: they run in Node as they are.
export default defineConfig({
  test: { environment: "node", include: ["test/**/*.test.ts"], env: { VINYLKRATE_LOG_LEVEL: "silent" } },
});
