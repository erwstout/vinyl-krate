import { and, desc, eq, gt, isNull, or } from "drizzle-orm";
import { BackgroundJob, Failures, GIVE_UP_AFTER } from "./background.ts";
import { coverColor } from "./coverColor.ts";
import type { Db } from "./db/client.ts";
import { releases } from "./db/schema.ts";
import { errorMessage } from "./errors.ts";
import { log } from "./log.ts";
import { downloadPicture, type PictureStore } from "./pictures.ts";
import { SourceError } from "./sources/client.ts";
import { COVER_ART_ARCHIVE, type CoverSubject, type MusicBrainz } from "./sources/musicbrainz.ts";
import { HOUR } from "./time.ts";

/** By width in pixels. Real ones are about a tenth of this. */
const MAX_BYTES = { 1200: 10 * 1024 * 1024, 500: 3 * 1024 * 1024 } as const;

type Release = typeof releases.$inferSelect;

export interface CoverFinderOptions {
  db: Db;
  store: PictureStore;
  musicBrainz: MusicBrainz;
  fetch?: typeof fetch;
}

/**
 * Finds covers for the records in the collection, one at a time in the
 * background. Only from the Cover Art Archive: Discogs doesn't allow keeping
 * its pictures. A record without a cover there is left without one; a search
 * that fails is tried again within the hour.
 */
export class CoverFinder extends BackgroundJob {
  private readonly options: CoverFinderOptions;
  private readonly failed = new Failures<number>();

  constructor(options: CoverFinderOptions) {
    super("Looking for covers", HOUR);
    this.options = options;
  }

  /** Cleans up after deleted records, and looks again for covers whose files are gone. */
  protected override async prepare(): Promise<void> {
    const { db, store } = this.options;
    const rows = await db
      .select({ id: releases.id, cover: releases.cover, thumb: releases.thumb })
      .from(releases)
      .where(or(gt(releases.cover, ""), gt(releases.thumb, "")));
    const missing = await store.keepOnly(rows.flatMap(({ cover, thumb }) => [cover, thumb]));
    const isMissing = (name: string | null) => name !== null && missing.has(name);
    for (const { id, cover, thumb } of rows) {
      if (!isMissing(cover) && !isMissing(thumb)) continue;
      await db.update(releases).set({ cover: null, thumb: null, color: null, coverCheckedAt: null }).where(eq(releases.id, id));
    }
  }

  protected async work(): Promise<void> {
    const { db } = this.options;
    const tried = new Set<number>();
    let failures = 0;
    while (!this.stopped && failures < GIVE_UP_AFTER) {
      // The newest first, asked again each time: a record someone just added goes before the rest of a long import.
      const waiting = await db.select({ id: releases.id }).from(releases).where(isNull(releases.coverCheckedAt)).orderBy(desc(releases.id));
      const next = this.failed.last(waiting, ({ id }) => id).find(({ id }) => !tried.has(id));
      if (!next) return;
      tried.add(next.id);
      const release = await db.select().from(releases).where(eq(releases.id, next.id)).get();
      if (!release) continue;
      try {
        const found = await this.find(release);
        const same = eq(releases.id, release.id);
        await db
          .update(releases)
          .set({ ...found, coverCheckedAt: new Date().toISOString() })
          // Finding nothing says nothing when an import's details came in meanwhile: they can hold the barcode.
          .where(found ? same : and(same, eq(releases.fetchedAt, release.fetchedAt)));
        failures = 0;
        this.failed.delete(release.id);
      } catch (err) {
        failures++;
        this.failed.add(release.id);
        log.warn(`No answer yet about the cover for record ${release.id}: ${errorMessage(err)}`);
      }
    }
  }

  private async find(release: Release): Promise<{ cover: string; thumb: string; color: string | null } | null> {
    const { store } = this.options;
    let failed: SourceError | null = null;
    for await (const subject of coverSubjects(this.options.musicBrainz, release)) {
      try {
        const [large, small] = await Promise.all([this.download(subject, 1200), this.download(subject, 500)]);
        if (!small) continue;
        const thumb = await store.save(small);
        return { thumb, cover: large ? await store.save(large) : thumb, color: coverColor(small) };
      } catch (err) {
        // The next place may work. If none does, this one is worth another try later.
        if (!(err instanceof SourceError)) throw err;
        failed = err;
      }
    }
    if (failed) throw failed;
    return null;
  }

  /** The front cover, or null when there is none. */
  private download({ type, id }: CoverSubject, size: 500 | 1200): Promise<Uint8Array | null> {
    const url = `${COVER_ART_ARCHIVE}/${type}/${id}/front-${size}`;
    return downloadPicture(url, { from: "The Cover Art Archive", maxBytes: MAX_BYTES[size], fetch: this.options.fetch });
  }
}

type Identity = Pick<Release, "source" | "sourceId" | "albumId" | "barcodes">;

/** What MusicBrainz knows this record as for certain, the exact pressing before the album. */
export async function* linkedSubjects(musicBrainz: MusicBrainz, { source, sourceId, albumId, barcodes }: Identity): AsyncGenerator<CoverSubject> {
  if (source === "musicbrainz") {
    if (sourceId) yield { type: "release", id: sourceId };
    if (albumId) yield { type: "release-group", id: albumId };
  }
  if (source !== "discogs") return;
  const pressing = sourceId && (await musicBrainz.fromDiscogs("release", sourceId));
  if (pressing) yield pressing;
  const album = albumId && (await musicBrainz.fromDiscogs("master", albumId));
  if (album) yield album;
  if (barcodes[0]) {
    const [match] = await musicBrainz.searchBarcode(barcodes[0]);
    if (match) yield { type: "release", id: match.sourceId };
  }
}

/** Where its cover may be. The last guess is by name, which is enough for a cover. */
async function* coverSubjects(musicBrainz: MusicBrainz, release: Release): AsyncGenerator<CoverSubject> {
  yield* linkedSubjects(musicBrainz, release);
  if (release.source === "musicbrainz") return;
  const album = await musicBrainz.album(release.artist, release.title);
  if (album) yield album;
}
