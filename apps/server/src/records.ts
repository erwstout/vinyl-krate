import type { AddRecord, CollectionRecord, Copy, CopyFields, NewCopy, RecordPage } from "@vinylkrate/shared";
import { and, asc, eq, notExists, sql } from "drizzle-orm";
import type { Conn, Db } from "./db/client.ts";
import { copies, releases } from "./db/schema.ts";
import { AppError } from "./errors.ts";
import type { Lookups } from "./lookups.ts";
import { sourceUrls } from "./sources/types.ts";
import { MINUTE } from "./time.ts";

type ReleaseRow = typeof releases.$inferSelect;
type CopyRow = typeof copies.$inferSelect;

/** A cover is found within this time after a record is added, or it is one that takes until the next try. */
const COVER_SEARCH = 2 * MINUTE;

const notFound = () => new AppError("This record isn't in the collection any more", 404);

/** Two added within a millisecond stay in the order they came. */
const oldestFirst = [asc(copies.addedAt), asc(sql`${copies}.rowid`)];

const coverUrl = (name: string | null) => (name ? `/api/covers/${name}` : null);

const toCopy = ({ releaseId: _releaseId, discogsInstanceId: _discogsInstanceId, ...copy }: CopyRow): Copy => copy;

function toRecord(row: ReleaseRow, rows: CopyRow[]): CollectionRecord {
  const { id, source, sourceId, albumId, title, artist, label, catalogNumber, year, country, format, genres, barcodes, color, detailsPending } = row;
  return {
    ...{ id, source, sourceId, albumId, title, artist, label, catalogNumber, year, country, format, genres, barcodes, color, detailsPending },
    cover: coverUrl(row.cover),
    thumb: coverUrl(row.thumb),
    coverPending: row.coverCheckedAt === null && rows.some(({ addedAt }) => Date.now() - Date.parse(addedAt) < COVER_SEARCH),
    copies: rows.map(toCopy),
  };
}

/** The whole collection: the phone searches, sorts and filters it by itself. */
export async function listRecords(db: Db): Promise<CollectionRecord[]> {
  const [releaseRows, copyRows] = await db.batch([
    db.select().from(releases),
    db
      .select()
      .from(copies)
      .orderBy(...oldestFirst),
  ]);
  const byRelease = Map.groupBy(copyRows, (copy) => copy.releaseId);
  return releaseRows.map((row) => toRecord(row, byRelease.get(row.id) ?? []));
}

export async function getRecord(db: Conn, id: number): Promise<RecordPage> {
  const row = await db.select().from(releases).where(eq(releases.id, id)).get();
  if (!row) throw notFound();
  const copyRows = await db
    .select()
    .from(copies)
    .where(eq(copies.releaseId, id))
    .orderBy(...oldestFirst);
  return { ...toRecord(row, copyRows), tracks: row.tracks, details: row.details, sourceUrl: row.sourceId && sourceUrls[row.source](row.sourceId) };
}

/** Adds a copy, looking the pressing up first if it is new here. Returns the record's ID. */
export async function addRecord(db: Db, lookups: Lookups, { release, copy }: AddRecord): Promise<number> {
  if (release.source === "manual") {
    return addOnce(db, copy, async (tx) => {
      const [row] = await tx
        .insert(releases)
        .values({ ...release, genres: [], barcodes: [], tracks: [], details: [] })
        .returning({ id: releases.id });
      return row?.id;
    });
  }
  const { source, sourceId } = release;
  // Outside the transaction: other requests would wait for the source's answer too.
  const details = (await findRelease(db, source, sourceId)) === undefined ? await lookups.release(source, sourceId) : null;
  return addOnce(db, copy, async (tx) => {
    if (details) await tx.insert(releases).values(details).onConflictDoNothing();
    // The source can answer with another ID than asked for, after merging two entries.
    return findRelease(tx, source, details?.sourceId ?? sourceId);
  });
}

export async function addCopy(db: Db, releaseId: number, copy: NewCopy): Promise<void> {
  await addOnce(db, copy, async (tx) => (await tx.select({ id: releases.id }).from(releases).where(eq(releases.id, releaseId)).get())?.id);
}

/**
 * Adds the copy to the record that `findRecord` finds or makes, and returns
 * that record's ID. A copy that is already there only gets the new values: the
 * phone sends it again, maybe corrected, when the first answer got lost.
 */
function addOnce(db: Db, copy: NewCopy, findRecord: (tx: Conn) => Promise<number | undefined>): Promise<number> {
  return db.transaction(async (tx) => {
    const added = await tx.select({ releaseId: copies.releaseId }).from(copies).where(eq(copies.id, copy.id)).get();
    if (added) {
      await updateCopy(tx, copy.id, copy);
      return added.releaseId;
    }
    const releaseId = await findRecord(tx);
    if (releaseId === undefined) throw notFound();
    await tx.insert(copies).values({ ...copy, releaseId });
    return releaseId;
  });
}

export async function updateCopy(db: Conn, id: string, fields: CopyFields): Promise<void> {
  const updated = await db.update(copies).set(fields).where(eq(copies.id, id)).returning({ id: copies.id });
  if (updated.length === 0) throw notFound();
}

/** Deletes a copy, and its record when it was the last one. Deleting it twice is fine. */
export async function deleteCopy(db: Db, id: string): Promise<void> {
  await db.batch([
    db.delete(copies).where(eq(copies.id, id)),
    db.delete(releases).where(notExists(db.select({ one: sql`1` }).from(copies).where(eq(copies.releaseId, releases.id)))),
  ]);
}

async function findRelease(db: Conn, source: ReleaseRow["source"], sourceId: string): Promise<number | undefined> {
  const row = await db
    .select({ id: releases.id })
    .from(releases)
    .where(and(eq(releases.source, source), eq(releases.sourceId, sourceId)))
    .get();
  return row?.id;
}
