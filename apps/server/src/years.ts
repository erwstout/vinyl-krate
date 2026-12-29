import { and, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { oneAtATime } from "./background.ts";
import type { Db } from "./db/client.ts";
import { releases } from "./db/schema.ts";
import { errorMessage } from "./errors.ts";
import { log } from "./log.ts";
import type { Lookups } from "./lookups.ts";
import { MINUTE } from "./time.ts";

/** After this many failures in a row a source is down or busy, not the album odd. */
const GIVE_UP_AFTER = 3;
const TRY_AGAIN = 10 * MINUTE;

/**
 * Looks up when the albums on the shelf and the wantlist first came out, one
 * at a time in the background. A source only says when a pressing did.
 */
export class YearFinder {
  /** Looks up every album still to do. Never rejects. */
  readonly run = oneAtATime("Looking up original years", () => this.findAll());
  private readonly options: { db: Db; lookups: Lookups };
  private timer: NodeJS.Timeout | null = null;
  private stopped = false;

  constructor(options: { db: Db; lookups: Lookups }) {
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
    const { db, lookups } = this.options;
    const waiting = await db
      .selectDistinct({ source: releases.source, albumId: releases.albumId })
      .from(releases)
      .where(and(isNull(releases.originalYearCheckedAt), isNotNull(releases.albumId)))
      .orderBy(desc(releases.id));
    // Without a token those from Discogs wait until there is one.
    const askDiscogs = waiting.some(({ source }) => source === "discogs") && (await lookups.discogsStatus()).username !== null;
    const failures = { discogs: 0, musicbrainz: 0 };
    for (const { source, albumId } of waiting) {
      if (this.stopped) return;
      if (source === "manual" || albumId === null || failures[source] >= GIVE_UP_AFTER || (source === "discogs" && !askDiscogs)) continue;
      try {
        const originalYear = await lookups.originalYear(source, albumId);
        await db
          .update(releases)
          .set({ originalYear, originalYearCheckedAt: new Date().toISOString() })
          .where(and(eq(releases.source, source), eq(releases.albumId, albumId)));
        failures[source] = 0;
      } catch (err) {
        failures[source]++;
        log.warn(`No answer yet about the first year of ${source} album ${albumId}: ${errorMessage(err)}`);
      }
    }
  }
}
