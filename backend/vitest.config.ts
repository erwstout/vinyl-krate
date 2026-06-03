import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    // Set required env vars before any module is imported so env.ts doesn't throw.
    env: {
      DATABASE_URL: "postgres://x:x@localhost:5432/x",
      JWT_SECRET: "test-secret-for-unit-tests-minimum-length",
      DISCOGS_TOKEN: "test-token",
    },
  },
});
