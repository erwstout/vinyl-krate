import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll } from "vitest";
import { type AppOptions, createApp } from "../src/app.ts";
import { CoverStore } from "../src/covers.ts";
import { DiscogsImporter } from "../src/discogsImport.ts";
import { openDatabase, runMigrations } from "../src/db/client.ts";
import { Lookups } from "../src/lookups.ts";
import { PhotoFinder } from "../src/photos.ts";
import { Wikimedia } from "../src/sources/wikimedia.ts";

export const migrationsDir = fileURLToPath(new URL("../drizzle", import.meta.url));
const assetsDir = fileURLToPath(new URL("../assets", import.meta.url));

const folders: string[] = [];
afterAll(() => {
  for (const folder of folders) rmSync(folder, { recursive: true, force: true });
});
export function temporaryFolder(): string {
  const folder = mkdtempSync(join(tmpdir(), "vinylkrate-"));
  folders.push(folder);
  return folder;
}

export async function testDatabase() {
  const database = openDatabase(":memory:");
  await runMigrations(database, migrationsDir);
  return database;
}

/** App on an in-memory database. Its lookups go nowhere unless a test passes a `fetch`. */
export async function testApp({ fetch, ...options }: Partial<AppOptions> & { fetch?: typeof globalThis.fetch } = {}) {
  const database = options.database ?? (await testDatabase());
  const lookups = new Lookups(database.db, { fetch: fetch ?? fakeFetch({}).fetch, minIntervalMs: 0 });
  const covers = new CoverStore(temporaryFolder());
  const photoStore = new CoverStore(temporaryFolder());
  const photos = new PhotoFinder({ db: database.db, store: photoStore, musicBrainz: lookups.musicBrainz, wikimedia: new Wikimedia({ minIntervalMs: 0 }) });
  const importer = new DiscogsImporter({ db: database.db, lookups, retryWaitMs: 0 });
  return createApp({ database, lookups, covers, photos, photoStore, importer, assetsDir, homeAssistant: true, version: "1.2.3", ...options });
}

type Answer = Response | Error | object | ((url: URL) => Response | object);

/**
 * Stands in for the outside world. Answers with the first entry whose key the
 * address contains: an object as JSON, an Error as no answer. Everything else is a 404.
 */
export function fakeFetch(answers: Record<string, Answer>) {
  const calls: { url: URL; headers: Headers }[] = [];
  const fetch = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(input);
    calls.push({ url, headers: new Headers(init?.headers) });
    const found = Object.entries(answers).find(([part]) => decodeURIComponent(url.href.replaceAll("+", " ")).includes(part))?.[1];
    const answer = typeof found === "function" ? found(url) : found;
    if (answer instanceof Error) throw answer;
    // Not just a clone: cancelling one waits for the original.
    if (answer instanceof Response) return new Response(await answer.clone().arrayBuffer(), answer);
    return answer ? Response.json(answer) : new Response("Not found", { status: 404 });
  }) as typeof globalThis.fetch;
  return { fetch, calls };
}
