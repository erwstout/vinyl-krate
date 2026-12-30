import type { ChangeWant, FoundPressing, Want } from "@vinylkrate/shared";
import { desc, eq } from "drizzle-orm";
import type { Conn, Db } from "./db/client.ts";
import { releases, wants } from "./db/schema.ts";
import { AppError } from "./errors.ts";
import type { Lookups } from "./lookups.ts";
import { deleteUnusedReleases, listedColumns, lookUpRelease, releaseFacts } from "./releases.ts";

/** The whole wantlist, newest first. */
export async function listWants(db: Db): Promise<Want[]> {
  const rows = await db
    .select({ wants, releases: listedColumns })
    .from(wants)
    .innerJoin(releases, eq(wants.releaseId, releases.id))
    .orderBy(desc(wants.addedAt), desc(wants.releaseId));
  return rows.flatMap(({ wants: { releaseId: _releaseId, ...want }, releases: row }) => {
    const { source, sourceId } = row;
    // Only looked-up pressings can be wanted.
    if (source === "manual" || sourceId === null) return [];
    return { ...releaseFacts(row, [want.addedAt]), source, sourceId, ...want };
  });
}

/** Wanting something twice changes nothing, so the phone can send it again after a lost answer. */
export async function addWant(db: Db, lookups: Lookups, { source, sourceId }: FoundPressing): Promise<number> {
  const saveRelease = await lookUpRelease(db, lookups, source, sourceId);
  return db.transaction(async (tx) => {
    const releaseId = await saved(saveRelease(tx));
    await tx.insert(wants).values({ releaseId }).onConflictDoNothing();
    return releaseId;
  });
}

/** Changes a want. For another pressing it moves to that one, which can be on the wantlist already. */
export async function updateWant(db: Db, lookups: Lookups, id: number, { pressing, ...fields }: ChangeWant): Promise<void> {
  const saveRelease = pressing && (await lookUpRelease(db, lookups, pressing.source, pressing.sourceId));
  await db.transaction(async (tx) => {
    const [want] = await tx.update(wants).set(fields).where(eq(wants.releaseId, id)).returning();
    if (!want) throw new AppError("This record isn't on the wantlist any more", 404);
    if (!saveRelease) return;
    const releaseId = await saved(saveRelease(tx));
    if (releaseId === id) return;
    await tx
      .insert(wants)
      .values({ ...want, releaseId })
      .onConflictDoUpdate({ target: wants.releaseId, set: fields });
    await removeWant(tx, id);
  });
}

/** The ID, unless the release was deleted in the meantime. */
async function saved(release: Promise<number | undefined>): Promise<number> {
  const id = await release;
  if (id === undefined) throw new AppError("That didn't work. Try again.", 409);
  return id;
}

async function removeWant(db: Conn, id: number): Promise<void> {
  await db.delete(wants).where(eq(wants.releaseId, id));
  await deleteUnusedReleases(db);
}

/** Deleting it twice is fine. */
export const deleteWant = (db: Db, id: number): Promise<void> => db.transaction((tx) => removeWant(tx, id));
