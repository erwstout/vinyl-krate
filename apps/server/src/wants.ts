import { sameAlbum } from "@vinylkrate/shared";
import { and, eq, inArray, notExists, sql } from "drizzle-orm";
import type { Conn } from "./db/client.ts";
import { copies, releases, wants } from "./db/schema.ts";

/**
 * Takes what was just added to the collection off the wantlist: the pressing
 * itself, and the album when any pressing would do.
 */
export async function dropFoundWants(tx: Conn, addedIds: number[]): Promise<void> {
  const { id, source, albumId, artist, title } = releases;
  const album = { id, source, albumId, artist, title };
  const wanted = await tx
    .select({ ...album, anyPressing: wants.anyPressing })
    .from(wants)
    .innerJoin(releases, eq(wants.releaseId, releases.id));
  if (wanted.length === 0) return;
  // All of them, not by ID: an import adds more than SQLite takes in one list.
  const adding = new Set(addedIds);
  const added = (await tx.select(album).from(releases)).filter((release) => adding.has(release.id));
  const found = wanted.filter((want) => adding.has(want.id) || (want.anyPressing && added.some((release) => sameAlbum(want, release))));
  if (found.length === 0) return;
  await tx.delete(wants).where(
    inArray(
      wants.releaseId,
      found.map((want) => want.id),
    ),
  );
  await deleteUnusedReleases(tx);
}

/** Deletes the releases that nobody has a copy of or wants. */
export const deleteUnusedReleases = (db: Conn) =>
  db
    .delete(releases)
    .where(
      and(
        notExists(db.select({ one: sql`1` }).from(copies).where(eq(copies.releaseId, releases.id))),
        notExists(db.select({ one: sql`1` }).from(wants).where(eq(wants.releaseId, releases.id))),
      ),
    );
