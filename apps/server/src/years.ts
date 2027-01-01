import type { LookupSource } from "@vinylkrate/shared";
import { and, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { ListJob } from "./background.ts";
import type { Db } from "./db/client.ts";
import { releases } from "./db/schema.ts";
import type { Lookups } from "./lookups.ts";
import { MINUTE } from "./time.ts";

const TRY_AGAIN = 10 * MINUTE;

/** An album, at the source that knows it. */
interface Waiting {
  source: LookupSource;
  albumId: string;
}

/**
 * Looks up when the albums on the shelf and the wantlist first came out, one
 * at a time in the background. A source only says when a pressing did.
 */
export class YearFinder extends ListJob<Waiting, string> {
  private readonly options: { db: Db; lookups: Lookups };

  constructor(options: { db: Db; lookups: Lookups }) {
    super("Looking up original years", TRY_AGAIN);
    this.options = options;
  }

  protected async waiting(): Promise<Waiting[]> {
    const { db, lookups } = this.options;
    const rows = await db
      .selectDistinct({ source: releases.source, albumId: releases.albumId })
      .from(releases)
      .where(and(isNull(releases.originalYearCheckedAt), isNotNull(releases.albumId)))
      .orderBy(desc(releases.id));
    // Without a token those from Discogs wait until there is one.
    const askDiscogs = rows.some(({ source }) => source === "discogs") && (await lookups.discogsStatus()).username !== null;
    return rows.flatMap(({ source, albumId }) =>
      source === "manual" || albumId === null || (source === "discogs" && !askDiscogs) ? [] : [{ source, albumId }],
    );
  }

  protected keyOf({ source, albumId }: Waiting): string {
    return `${source} ${albumId}`;
  }

  protected override sourceOf({ source }: Waiting): string {
    return source;
  }

  protected failure({ source, albumId }: Waiting): string {
    return `No answer yet about the first year of ${source} album ${albumId}`;
  }

  protected async handle({ source, albumId }: Waiting): Promise<void> {
    const { db, lookups } = this.options;
    const originalYear = await lookups.originalYear(source, albumId);
    await db
      .update(releases)
      .set({ originalYear, originalYearCheckedAt: new Date().toISOString() })
      .where(and(eq(releases.source, source), eq(releases.albumId, albumId)));
  }
}
