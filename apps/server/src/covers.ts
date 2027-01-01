import { and, desc, eq, gt, isNull, or } from "drizzle-orm";
import { ListJob } from "./background.ts";
import { coverColor } from "./coverColor.ts";
import type { Db } from "./db/client.ts";
import { releases } from "./db/schema.ts";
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
export class CoverFinder extends ListJob<{ id: number }, number> {
  private readonly options: CoverFinderOptions;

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

  /** The newest first. */
  protected waiting(): Promise<{ id: number }[]> {
    return this.options.db.select({ id: releases.id }).from(releases).where(isNull(releases.coverCheckedAt)).orderBy(desc(releases.id));
  }

  protected keyOf({ id }: { id: number }): number {
    return id;
  }

  protected failure({ id }: { id: number }): string {
    return `No answer yet about the cover for record ${id}`;
  }

  protected async handle({ id }: { id: number }): Promise<void> {
    const { db } = this.options;
    const same = eq(releases.id, id);
    const release = await db.select().from(releases).where(same).get();
    // Deleted meanwhile.
    if (!release) return;
    const found = await this.find(release);
    await db
      .update(releases)
      .set({ ...found, coverCheckedAt: new Date().toISOString() })
      // Finding nothing says nothing when an import's details came in meanwhile: they can hold the barcode.
      .where(found ? same : and(same, eq(releases.fetchedAt, release.fetchedAt)));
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
