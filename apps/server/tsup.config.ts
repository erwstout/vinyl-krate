import { defineConfig } from "tsup";

// Self-contained (no node_modules in the Docker image). Lazy imports, like the
// password checker, become their own chunks in dist/ and load on first use.
export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  platform: "node",
  target: "node26",
  outDir: "dist",
  clean: true,
  noExternal: [/.*/],
  // Keep "node:" prefixes: node:sqlite has no bare alias.
  removeNodeProtocol: false,
  // Releases pass their version. Other builds are "dev", which is never offered an update.
  define: { __VINYLKRATE_VERSION__: JSON.stringify(process.env.VINYLKRATE_VERSION || "dev") },
  banner: {
    // Some bundled deps call require(); give ESM a require.
    js: "import { createRequire as __vkCreateRequire } from 'node:module'; const require = __vkCreateRequire(import.meta.url);",
  },
});
