import type { AddWant, Want, WantFields } from "@vinylkrate/shared";
import { desc, eq } from "drizzle-orm";
import type { Db } from "./db/client.ts";
import { releases, wants } from "./db/schema.ts";
import { AppError } from "./errors.ts";
import type { Lookups } from "./lookups.ts";
import { coverPending, lookUpRelease, releaseFacts } from "./records.ts";
import { deleteUnusedReleases } from "./wants.ts";

/** The whole wantlist, newest first. */
export async function listWants(db: Db): Promise<Want[]> {
  const rows = await db.select().from(wants).innerJoin(releases, eq(wants.releaseId, releases.id)).orderBy(desc(wants.addedAt), desc(wants.releaseId));
  return rows.flatMap(({ wants: { releaseId: _releaseId, ...want }, releases: row }) => {
    const { source, sourceId } = row;
    // Only looked-up pressings can be wanted.
    if (source === "manual" || sourceId === null) return [];
    return {
      ...releaseFacts(row),
      source,
      sourceId,
      coverPending: coverPending(row.coverCheckedAt, [want.addedAt]),
      ...want,
    };
  });
}

/** Wanting something twice changes nothing, so the phone can send it again after a lost answer. */
export async function addWant(db: Db, lookups: Lookups, { source, sourceId }: AddWant): Promise<number> {
  const saveRelease = await lookUpRelease(db, lookups, source, sourceId);
  return db.transaction(async (tx) => {
    const releaseId = await saveRelease(tx);
    // Deleted in the meantime.
    if (releaseId === undefined) throw new AppError("That didn't work. Try again.", 409);
    await tx.insert(wants).values({ releaseId }).onConflictDoNothing();
    return releaseId;
  });
}

export async function updateWant(db: Db, id: number, fields: WantFields): Promise<void> {
  const updated = await db.update(wants).set(fields).where(eq(wants.releaseId, id)).returning({ id: wants.releaseId });
  if (updated.length === 0) throw new AppError("This record isn't on the wantlist any more", 404);
}

/** Deleting it twice is fine. */
export async function deleteWant(db: Db, id: number): Promise<void> {
  await db.batch([db.delete(wants).where(eq(wants.releaseId, id)), deleteUnusedReleases(db)]);
}
