import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import cookieParser from "cookie-parser";
import { authRouter } from "./auth/routes.js";
import { requireAuth } from "./auth/middleware.js";
import { discogsRouter } from "./discogs/routes.js";
import { libraryRouter } from "./library/routes.js";
import { imagesRouter } from "./images/routes.js";

const here = dirname(fileURLToPath(import.meta.url));
// In the built image the frontend is copied next to the backend's dist.
const staticDir = join(here, "..", "public");

export function createApp(): express.Express {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());

  // --- API ---
  const api = express.Router();
  api.get("/health", (_req, res) => res.json({ ok: true }));
  api.use("/auth", authRouter);
  api.use("/discogs", requireAuth, discogsRouter);
  api.use("/library", requireAuth, libraryRouter);
  api.use("/images", requireAuth, imagesRouter);
  app.use("/api", api);

  // --- Static SPA ---
  if (existsSync(staticDir)) {
    const indexHtml = readFileSync(join(staticDir, "index.html"), "utf8");
    app.use(express.static(staticDir, { index: false }));

    // SPA fallback. We inject the ingress base path (Home Assistant sends
    // `X-Ingress-Path`) so the router and API client work behind a prefix
    // without a rebuild. Defaults to "/" for plain CasaOS/standalone use.
    app.get("*", (req, res) => {
      const basePath = (req.headers["x-ingress-path"] as string | undefined) ?? "";
      const html = indexHtml.replace(
        "</head>",
        `<script>window.__BASE_PATH__=${JSON.stringify(basePath)};</script></head>`,
      );
      res.setHeader("Content-Type", "text/html");
      res.send(html);
    });
  }

  return app;
}
