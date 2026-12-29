import { z } from "@vinylkrate/shared";
import { eq } from "drizzle-orm";
import type { Conn } from "./db/client.ts";
import { settings } from "./db/schema.ts";

/** Known settings keys and what their values look like. */
const settingSchemas = {
  /** The owner's personal access token, and whose it is. */
  discogs: z.object({ token: z.string(), username: z.string() }),
  /**
   * Every copy at Discogs that an import has dealt with, by instance ID. Also
   * those deleted here since, so the next import asks before bringing one back.
   */
  discogsImported: z.array(z.number().int()),
};
type Settings = { [K in keyof typeof settingSchemas]: z.output<(typeof settingSchemas)[K]> };

export async function getSetting<K extends keyof Settings>(db: Conn, key: K): Promise<Settings[K] | null> {
  const row = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, key)).get();
  // Unreadable is the same as not set: the person can set it again.
  return (settingSchemas[key].safeParse(row?.value).data as Settings[K] | undefined) ?? null;
}

export async function setSetting<K extends keyof Settings>(db: Conn, key: K, value: Settings[K]): Promise<void> {
  await db
    .insert(settings)
    .values({ key, value })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date().toISOString() } });
}

export async function deleteSetting(db: Conn, key: keyof Settings): Promise<void> {
  await db.delete(settings).where(eq(settings.key, key));
}
