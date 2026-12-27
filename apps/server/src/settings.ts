import { eq } from "drizzle-orm";
import type { Conn } from "./db/client.ts";
import { settings } from "./db/schema.ts";

/** Known settings keys and their value types. */
export interface SettingsMap {
  /** The owner's personal access token, and whose it is. */
  discogs: { token: string; username: string };
}

export async function getSetting<K extends keyof SettingsMap>(db: Conn, key: K): Promise<SettingsMap[K] | null> {
  const row = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, key)).get();
  // Each key is only ever written with its own type (setSetting), so the stored value is that type.
  return (row?.value as SettingsMap[K] | undefined) ?? null;
}

export async function setSetting<K extends keyof SettingsMap>(db: Conn, key: K, value: SettingsMap[K]): Promise<void> {
  await db
    .insert(settings)
    .values({ key, value })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date().toISOString() } });
}

export async function deleteSetting(db: Conn, key: keyof SettingsMap): Promise<void> {
  await db.delete(settings).where(eq(settings.key, key));
}
