import { AlbumIndex, type LookupSource } from "@vinylkrate/shared";
import { and, eq, getTableColumns, inArray, notExists, sql } from "drizzle-orm";
import type { Conn, Db } from "./db/client.ts";
import { copies, releases, wants } from "./db/schema.ts";
import type { Lookups } from "./lookups.ts";
import { MINUTE } from "./time.ts";

/* What the collection and the wantlist share: both are about releases. */

/** All but what only a record's own page shows. Reading that for thousands of records at once would hold up the server. */
const { tracks: _tracks, details: _details, ...columns } = getTableColumns(releases);
export const listedColumns = columns;
export type ListedRelease = Omit<typeof releases.$inferSelect, "tracks" | "details">;

/** A cover is found within this time after a record is added, or it is one that takes until the next try. */
const COVER_SEARCH = 2 * MINUTE;

const coverUrl = (name: string | null) => (name ? `/api/covers/${name}` : null);

/** What the collection and the wantlist both show of a release. `addedAt`: when its copies or its want were added. */
export function releaseFacts(row: ListedRelease, addedAt: string[]) {
  const { id, source, sourceId, albumId, title, artist, label, catalogNumber, year, originalYear, country, format, genres, barcodes, color } = row;
  return {
    ...{ id, source, sourceId, albumId, title, artist, label, catalogNumber, year, originalYear, country, format, genres, barcodes, color },
    cover: coverUrl(row.cover),
    thumb: coverUrl(row.thumb),
    coverPending: row.coverCheckedAt === null && addedAt.some((time) => Date.now() - Date.parse(time) < COVER_SEARCH),
  };
}

/** Looks a pressing up if it is new here. Returns what saves it, inside a transaction, and gives its ID. */
export async function lookUpRelease(db: Db, lookups: Lookups, source: LookupSource, sourceId: string): Promise<(tx: Conn) => Promise<number | undefined>> {
  const details = (await findRelease(db, source, sourceId)) === undefined ? await lookups.release(source, sourceId) : null;
  return async (tx) => {
    if (details) await tx.insert(releases).values(details).onConflictDoNothing();
    // The source can answer with another ID than asked for, after merging two entries.
    return findRelease(tx, source, details?.sourceId ?? sourceId);
  };
}

async function findRelease(db: Conn, source: LookupSource, sourceId: string): Promise<number | undefined> {
  const row = await db
    .select({ id: releases.id })
    .from(releases)
    .where(and(eq(releases.source, source), eq(releases.sourceId, sourceId)))
    .get();
  return row?.id;
}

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
  const added = new AlbumIndex((await tx.select(album).from(releases)).filter((release) => adding.has(release.id)));
  const found = wanted.filter((want) => adding.has(want.id) || (want.anyPressing && added.has(want)));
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
