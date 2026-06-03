import { defineConfig, mergeConfig } from "vitest/config";
import viteConfig from "./vite.config";

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: "jsdom",
      globals: true,
      setupFiles: ["./src/test/setup.ts"],
      // uac-ui's ESM dist imports MUI subpaths as directories, which Node ESM
      // can't resolve. Inlining these packages forces vitest to transform them
      // through Vite's bundler, which handles MUI's `exports` map correctly.
      server: {
        deps: {
          inline: [
            "@buschschwick/uac-ui",
            "@mui/material",
            "@mui/system",
            "@emotion/react",
            "@emotion/styled",
          ],
        },
      },
    },
  }),
);
