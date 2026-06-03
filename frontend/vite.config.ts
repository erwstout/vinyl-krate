import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Relative base so the built assets resolve correctly whether the app is served
// at the domain root (CasaOS/standalone) or behind an ingress path prefix
// (Home Assistant). The runtime base path is injected as `window.__BASE_PATH__`.
export default defineConfig({
  base: "./",
  plugins: [react()],
  server: {
    port: 5173,
    // During local dev, proxy API calls to the backend.
    proxy: {
      "/api": "http://localhost:8080",
    },
  },
});
