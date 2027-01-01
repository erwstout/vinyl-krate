import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { ListJob } from "./background.ts";
import type { Db } from "./db/client.ts";
import { releases } from "./db/schema.ts";
import { errorMessage } from "./errors.ts";
import { log } from "./log.ts";
import type { Lookups } from "./lookups.ts";
import { SourceError } from "./sources/client.ts";
import { MINUTE } from "./time.ts";

const TRY_AGAIN = 10 * MINUTE;

interface Waiting {
  id: number;
  sourceId: string;
}

export interface DetailsFinderOptions {
  db: Db;
  lookups: Lookups;
  /** Called when there are new details, which can lead to a cover that wasn't found without them. */
  onFound?: () => void;
}

/**
 * Looks up the tracks and other details of imported records, one at a time in
 * the background: Discogs allows one call a second. What is left goes on after
 * a restart, or once Discogs answers again.
 */
export class DetailsFinder extends ListJob<Waiting, number> {
  private readonly options: DetailsFinderOptions;
  /** Whether this run got any answer. */
  private found = false;

  constructor(options: DetailsFinderOptions) {
    super("Looking up imported records", TRY_AGAIN);
    this.options = options;
  }

  protected override async work(): Promise<void> {
    this.found = false;
    try {
      await super.work();
    } finally {
      // Also when the rest failed: what was found can lead to a cover.
      if (this.found) this.options.onFound?.();
    }
  }

  protected async waiting(): Promise<Waiting[]> {
    const { db, lookups } = this.options;
    const rows = await db
      .select({ id: releases.id, sourceId: releases.sourceId })
      .from(releases)
      .where(and(eq(releases.detailsPending, true), eq(releases.source, "discogs")))
      .orderBy(desc(releases.id));
    // Without a token they wait until there is one.
    if (rows.length === 0 || (await lookups.discogsStatus()).username === null) return [];
    return rows.flatMap(({ id, sourceId }) => (sourceId === null ? [] : [{ id, sourceId }]));
  }

  protected keyOf({ id }: Waiting): number {
    return id;
  }

  protected failure({ id }: Waiting): string {
    return `No details yet for record ${id}`;
  }

  protected async handle({ id, sourceId }: Waiting): Promise<void> {
    const { db, lookups } = this.options;
    const details = await lookups.discogsRelease(sourceId).catch((err: unknown) => {
      if (!(err instanceof SourceError && err.unreadable)) throw err;
      log.warn(`Record ${id} keeps only its basics: ${errorMessage(err)}`);
      return null;
    });
    if (!details) {
      // Gone from Discogs, or unreadable. What the import knew stays.
      await db.update(releases).set({ detailsPending: false }).where(eq(releases.id, id));
      this.found = true;
      return;
    }
    // Its ID stays too: Discogs answers with another one after merging two entries, and that one can be here already.
    const { source: _source, sourceId: _sourceId, ...facts } = details;
    await db.batch([
      // Discogs can have moved it to another album since the import. That one has its own first year.
      db
        .update(releases)
        .set({ originalYear: null, originalYearCheckedAt: null })
        .where(and(eq(releases.id, id), sql`${releases.albumId} is not ${facts.albumId}`)),
      db
        .update(releases)
        .set({ ...facts, detailsPending: false, fetchedAt: new Date().toISOString() })
        .where(eq(releases.id, id)),
      // The barcode is new, so a search for the cover that found nothing is worth repeating.
      db
        .update(releases)
        .set({ coverCheckedAt: null })
        .where(and(eq(releases.id, id), isNull(releases.cover))),
    ]);
    this.found = true;
  }
}
