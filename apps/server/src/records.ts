import type { AddRecord, CollectionRecord, Copy, CopyFields, NewCopy, RecordPage } from "@vinylkrate/shared";
import { asc, eq, inArray, sql } from "drizzle-orm";
import type { Conn, Db } from "./db/client.ts";
import { copies, releases } from "./db/schema.ts";
import { AppError } from "./errors.ts";
import type { Lookups } from "./lookups.ts";
import { sourceUrls } from "./sources/types.ts";
import { deleteUnusedReleases, dropFoundWants, type ListedRelease, listedColumns, lookUpRelease, releaseFacts } from "./releases.ts";

type CopyRow = typeof copies.$inferSelect;

const notFound = () => new AppError("This record isn't in the collection any more", 404);

/** Two added within a millisecond stay in the order they came. */
const oldestFirst = [asc(copies.addedAt), asc(sql`${copies}.rowid`)];

const toCopy = ({ releaseId: _releaseId, discogsInstanceId: _discogsInstanceId, ...copy }: CopyRow): Copy => copy;

const toRecord = (row: ListedRelease, rows: CopyRow[]): CollectionRecord => ({
  ...releaseFacts(
    row,
    rows.map(({ addedAt }) => addedAt),
  ),
  detailsPending: row.detailsPending,
  copies: rows.map(toCopy),
});

/** The whole collection: the phone searches, sorts and filters it by itself. */
export async function listRecords(db: Db): Promise<CollectionRecord[]> {
  const [releaseRows, copyRows] = await db.batch([
    db.select(listedColumns).from(releases),
    db
      .select()
      .from(copies)
      .orderBy(...oldestFirst),
  ]);
  const byRelease = Map.groupBy(copyRows, (copy) => copy.releaseId);
  return releaseRows.flatMap((row) => {
    const own = byRelease.get(row.id);
    // Without copies it is only on the wantlist.
    return own ? [toRecord(row, own)] : [];
  });
}

export async function getRecord(db: Conn, id: number): Promise<RecordPage> {
  const row = await db.select().from(releases).where(eq(releases.id, id)).get();
  if (!row) throw notFound();
  const copyRows = await db
    .select()
    .from(copies)
    .where(eq(copies.releaseId, id))
    .orderBy(...oldestFirst);
  // Only on the wantlist.
  if (copyRows.length === 0) throw notFound();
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
  const saveRelease = await lookUpRelease(db, lookups, source, sourceId);
  return addOnce(db, copy, saveRelease);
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
    await dropFoundWants(tx, [releaseId]);
    return releaseId;
  });
}

export async function updateCopy(db: Conn, id: string, fields: CopyFields): Promise<void> {
  const updated = await db.update(copies).set(fields).where(eq(copies.id, id)).returning({ id: copies.id });
  if (updated.length === 0) throw notFound();
}

/** Deletes copies, and the records nobody has a copy of any more or wants. Deleting them twice is fine. */
export async function deleteCopies(db: Db, ids: string[]): Promise<void> {
  // As one value: a whole collection is more than SQLite takes in a list.
  const chosen = sql`(select value from json_each(${JSON.stringify(ids)}))`;
  await db.batch([db.delete(copies).where(inArray(copies.id, chosen)), deleteUnusedReleases(db)]);
}
