import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { environment: "node", env: { VINYLKRATE_LOG_LEVEL: "silent" } },
});
