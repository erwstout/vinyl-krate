import { and, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { BackgroundJob, Failures, GIVE_UP_AFTER } from "./background.ts";
import type { Db } from "./db/client.ts";
import { releases } from "./db/schema.ts";
import { errorMessage } from "./errors.ts";
import { log } from "./log.ts";
import type { Lookups } from "./lookups.ts";
import { MINUTE } from "./time.ts";

const TRY_AGAIN = 10 * MINUTE;

/**
 * Looks up when the albums on the shelf and the wantlist first came out, one
 * at a time in the background. A source only says when a pressing did.
 */
export class YearFinder extends BackgroundJob {
  private readonly options: { db: Db; lookups: Lookups };
  private readonly failed = new Failures<string>();

  constructor(options: { db: Db; lookups: Lookups }) {
    super("Looking up original years", TRY_AGAIN);
    this.options = options;
  }

  protected async work(): Promise<void> {
    const { db, lookups } = this.options;
    const waiting = await db
      .selectDistinct({ source: releases.source, albumId: releases.albumId })
      .from(releases)
      .where(and(isNull(releases.originalYearCheckedAt), isNotNull(releases.albumId)))
      .orderBy(desc(releases.id));
    // Without a token those from Discogs wait until there is one.
    const askDiscogs = waiting.some(({ source }) => source === "discogs") && (await lookups.discogsStatus()).username !== null;
    const failures = { discogs: 0, musicbrainz: 0 };
    const keyOf = ({ source, albumId }: (typeof waiting)[number]) => `${source} ${albumId}`;
    for (const album of this.failed.last(waiting, keyOf)) {
      const { source, albumId } = album;
      if (this.stopped) return;
      if (source === "manual" || albumId === null || failures[source] >= GIVE_UP_AFTER || (source === "discogs" && !askDiscogs)) continue;
      try {
        const originalYear = await lookups.originalYear(source, albumId);
        await db
          .update(releases)
          .set({ originalYear, originalYearCheckedAt: new Date().toISOString() })
          .where(and(eq(releases.source, source), eq(releases.albumId, albumId)));
        failures[source] = 0;
        this.failed.delete(keyOf(album));
      } catch (err) {
        failures[source]++;
        this.failed.add(keyOf(album));
        log.warn(`No answer yet about the first year of ${source} album ${albumId}: ${errorMessage(err)}`);
      }
    }
  }
}
