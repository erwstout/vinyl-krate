import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { type ApiErrorBody, type Connection, echoSchema, type Health } from "@vinylkrate/shared";
import { sql } from "drizzle-orm";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { HTTPException } from "hono/http-exception";
import { secureHeaders } from "hono/secure-headers";
import { pinoLogger } from "hono-pino";
import { type Env, identifyCaller } from "./caller.ts";
import type { Database } from "./db/client.ts";
import type { DiscogsImporter } from "./discogsImport.ts";
import { AppError, errorReason } from "./errors.ts";
import { log } from "./log.ts";
import type { Lookups } from "./lookups.ts";
import type { PhotoFinder } from "./photos.ts";
import type { PictureStore } from "./pictures.ts";
import { artistRoutes, collectionRoutes, importRoutes, lookupRoutes, wantRoutes } from "./routes.ts";
import { jsonBody } from "./validate.ts";
import { version as buildVersion } from "./version.ts";

export interface AppOptions {
  database: Database;
  lookups: Lookups;
  covers: PictureStore;
  photos: PhotoFinder;
  importer: DiscogsImporter;
  /** Called when a record was added or wanted, to look for its cover and its artist's photo. */
  onRecordAdded?: () => void;
  /** Called when there is a new Discogs token, for the work that waits for one. */
  onTokenSaved?: () => void;
  /** The page Home Assistant shows and the test cover. */
  assetsDir: string;
  /** Running as a Home Assistant app, which says who is calling. */
  homeAssistant: boolean;
  /** The running version. Default: this build's. Tests pass one. */
  version?: string;
}

/** Most bytes in a JSON request. */
export const MAX_JSON_BYTES = 1024 * 1024;

/**
 * What the phone app's connection check calls: a read, a write and an image,
 * the three kinds of request that have to get through Home Assistant.
 */
function connectionRoutes({ assetsDir, version = buildVersion }: AppOptions) {
  return new Hono<Env>()
    .get("/", (c) => c.json({ version, user: c.var.user } satisfies Connection))
    .post("/echo", jsonBody(echoSchema), (c) => c.json(c.req.valid("json")))
    .get("/cover", async (c) => {
      c.header("Content-Type", "image/png");
      // Every check has to load it again.
      c.header("Cache-Control", "no-store");
      return c.body(new Uint8Array(await readFile(join(assetsDir, "test-cover.png"))));
    });
}

/** The JSON API, mounted at /api. Chained so its routes stay in the type. */
function createApi(options: AppOptions) {
  const { database, homeAssistant, version = buildVersion } = options;
  return (
    new Hono<Env>()
      // Before the caller check: Docker and Home Assistant's watchdog call it.
      .get("/health", async (c) => {
        let db: Health["db"] = "ok";
        try {
          await database.db.get(sql`select 1`);
        } catch {
          db = "error";
        }
        const body: Health = { status: db, version, db };
        return c.json(body, db === "ok" ? 200 : 503);
      })
      .use(identifyCaller(homeAssistant))
      .route("/connection", connectionRoutes(options))
      .route("/", collectionRoutes(options))
      .route("/", wantRoutes(options))
      .route("/", artistRoutes(options))
      .route("/", lookupRoutes(options))
      .route("/", importRoutes(options))
      // The phone app knows this text and says to update: keep it as it is.
      .all("*", (c) => c.json({ error: "Not found" } satisfies ApiErrorBody, 404))
  );
}

/** API routes, for the phone app's typed client. */
export type ApiRoutes = ReturnType<typeof createApi>;

export function createApp(options: AppOptions) {
  const app = new Hono<Env>();
  app.onError((err, c) => {
    if (err instanceof AppError) {
      // Without this the log only says that it failed. Path only: a query string can hold a search.
      if (err.status === 502) log.warn(`${c.req.method} ${c.req.path} failed: ${errorReason(err)}`);
      return c.json(err.body(), err.status);
    }
    // Hono's own, such as a body that isn't JSON.
    if (err instanceof HTTPException) return c.json({ error: err.message } satisfies ApiErrorBody, err.status);
    log.error({ err }, `${c.req.method} ${c.req.path} failed`);
    return c.json({ error: "Something went wrong on the server" } satisfies ApiErrorBody, 500);
  });
  // One line per API call, at debug (errors at error). Method and path only:
  // headers carry the ingress session and query strings can hold searches.
  app.use(
    "/api/*",
    pinoLogger({
      pino: log,
      http: {
        reqId: false,
        onReqBindings: () => ({}),
        onResBindings: () => ({}),
        // A 502 is a source that didn't help, which has its own line: see onError.
        onResLevel: (c) => (c.res.status >= 500 && c.res.status !== 502 ? "error" : "debug"),
        onResMessage: (c) => `${c.req.method} ${c.req.path} ${c.res.status}`,
      },
    }),
  );
  app.use(
    secureHeaders({
      // Left to Home Assistant, whose host name this is.
      strictTransportSecurity: false,
      contentSecurityPolicy: { defaultSrc: ["'none'"], styleSrc: ["'unsafe-inline'"], frameAncestors: ["'self'"], baseUri: ["'none'"], formAction: ["'none'"] },
    }),
  );
  app.use("/api/*", bodyLimit({ maxSize: MAX_JSON_BYTES, onError: (c) => c.json({ error: "Request too large" } satisfies ApiErrorBody, 413) }));
  app.route("/api", createApi(options));
  // What Home Assistant's sidebar opens. The collection itself is in the phone app.
  app.get("/", async (c) => c.html(await readFile(join(options.assetsDir, "index.html"), "utf8")));
  return app;
}
