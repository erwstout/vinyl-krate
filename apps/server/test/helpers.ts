import { fileURLToPath } from "node:url";
import { type AppOptions, createApp } from "../src/app.ts";
import { openDatabase, runMigrations } from "../src/db/client.ts";

export const migrationsDir = fileURLToPath(new URL("../drizzle", import.meta.url));
const assetsDir = fileURLToPath(new URL("../assets", import.meta.url));

export async function testDatabase() {
  const database = openDatabase(":memory:");
  await runMigrations(database, migrationsDir);
  return database;
}

/** App on an in-memory database. */
export async function testApp(options: Partial<AppOptions> = {}) {
  return createApp({ database: await testDatabase(), assetsDir, homeAssistant: true, version: "1.2.3", ...options });
}
