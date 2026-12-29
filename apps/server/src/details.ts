import { and, desc, eq, isNull } from "drizzle-orm";
import { oneAtATime } from "./background.ts";
import type { Db } from "./db/client.ts";
import { releases } from "./db/schema.ts";
import { errorMessage } from "./errors.ts";
import { log } from "./log.ts";
import type { Lookups } from "./lookups.ts";
import { SourceError } from "./sources/client.ts";
import { MINUTE } from "./time.ts";

/** After this many failures in a row Discogs is probably down or busy. */
const GIVE_UP_AFTER = 3;
const TRY_AGAIN = 10 * MINUTE;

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
export class DetailsFinder {
  /** Looks up everything still to do. Never rejects. */
  readonly run = oneAtATime("Looking up imported records", () => this.findAll());
  private readonly options: DetailsFinderOptions;
  /** These failed before, so the others go first: a few that always fail never hold up the rest. */
  private readonly failed = new Set<number>();
  private timer: NodeJS.Timeout | null = null;
  private stopped = false;

  constructor(options: DetailsFinderOptions) {
    this.options = options;
  }

  /** Looks now and every ten minutes. */
  start(): void {
    void this.run();
    this.timer = setInterval(() => void this.run(), TRY_AGAIN);
    this.timer.unref();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
  }

  private async findAll(): Promise<void> {
    const { db, lookups, onFound } = this.options;
    const waiting = await db
      .select({ id: releases.id, sourceId: releases.sourceId })
      .from(releases)
      .where(and(eq(releases.detailsPending, true), eq(releases.source, "discogs")))
      .orderBy(desc(releases.id));
    // Without a token they wait until there is one.
    if (waiting.length === 0 || (await lookups.discogsStatus()).username === null) return;
    let failures = 0;
    let found = 0;
    const inOrder = [...waiting.filter(({ id }) => !this.failed.has(id)), ...waiting.filter(({ id }) => this.failed.has(id))];
    for (const { id, sourceId } of inOrder) {
      if (this.stopped || failures >= GIVE_UP_AFTER) break;
      if (sourceId === null) continue;
      try {
        await this.find(id, sourceId);
        this.failed.delete(id);
        failures = 0;
        found++;
      } catch (err) {
        this.failed.add(id);
        failures++;
        log.warn(`No details yet for record ${id}: ${errorMessage(err)}`);
      }
    }
    if (found > 0) onFound?.();
  }

  private async find(id: number, sourceId: string): Promise<void> {
    const { db, lookups } = this.options;
    const details = await lookups.discogsRelease(sourceId).catch((err: unknown) => {
      if (!(err instanceof SourceError && err.unreadable)) throw err;
      log.warn(`Record ${id} keeps only its basics: ${errorMessage(err)}`);
      return null;
    });
    if (!details) {
      // Gone from Discogs, or unreadable. What the import knew stays.
      await db.update(releases).set({ detailsPending: false }).where(eq(releases.id, id));
      return;
    }
    // Its ID stays too: Discogs answers with another one after merging two entries, and that one can be here already.
    const { source: _source, sourceId: _sourceId, ...facts } = details;
    await db.batch([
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
  }
}
