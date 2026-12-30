import { type ArtistPhotos, groupByArtist } from "@vinylkrate/shared";
import { desc, eq, exists, inArray } from "drizzle-orm";
import { BackgroundJob, Failures, GIVE_UP_AFTER } from "./background.ts";
import { linkedSubjects } from "./covers.ts";
import type { Db } from "./db/client.ts";
import { artists, copies, releases } from "./db/schema.ts";
import { errorMessage } from "./errors.ts";
import { log } from "./log.ts";
import { downloadPicture, type PictureStore } from "./pictures.ts";
import type { MusicBrainz } from "./sources/musicbrainz.ts";
import { commonsPhotoName, type Wikimedia } from "./sources/wikimedia.ts";
import { HOUR } from "./time.ts";

type Release = Pick<typeof releases.$inferSelect, "source" | "sourceId" | "albumId" | "barcodes" | "artist" | "title" | "fetchedAt">;
type Found = Pick<typeof artists.$inferInsert, "photo" | "thumb" | "credit">;

/** How many of someone's records to look up to learn who they are. */
const RECORDS_TO_TRY = 3;
/** Real ones are about a tenth of this. */
const MAX_BYTES = 10 * 1024 * 1024;

const photoUrl = (name: string) => `/api/artists/photos/${name}`;

export interface PhotoFinderOptions {
  db: Db;
  store: PictureStore;
  musicBrainz: MusicBrainz;
  wikimedia: Wikimedia;
  fetch?: typeof fetch;
}

/**
 * Finds photos of the artists in the collection, one at a time in the
 * background. MusicBrainz knows who made a record and where a photo of them is
 * on Wikimedia Commons. It is asked about the record, not the name: names are
 * shared, and the wrong person is worse than no photo.
 */
export class PhotoFinder extends BackgroundJob {
  private readonly options: PhotoFinderOptions;
  private readonly failed = new Failures<string>();
  private searching = false;

  constructor(options: PhotoFinderOptions) {
    super("Looking for artist photos", HOUR);
    this.options = options;
  }

  /** A stored photo, or null for an unknown or invalid name. */
  read(name: string) {
    return this.options.store.read(name);
  }

  /** Cleans up after deleted records, and looks again for photos whose files are gone. */
  protected override async prepare(): Promise<void> {
    const { db, store } = this.options;
    const collected = await this.collected();
    const rows = await db.select().from(artists);
    const missing = await store.keepOnly(rows.flatMap(({ key, photo, thumb }) => (collected.has(key) ? [photo, thumb] : [])));
    const isMissing = (name: string | null) => name !== null && missing.has(name);
    const gone = rows.filter(({ key, photo, thumb }) => !collected.has(key) || isMissing(photo) || isMissing(thumb)).map(({ key }) => key);
    // In parts: SQLite takes only so many values at a time.
    for (let i = 0; i < gone.length; i += 500) await db.delete(artists).where(inArray(artists.key, gone.slice(i, i + 500)));
  }

  async list(): Promise<ArtistPhotos> {
    const rows = await this.options.db.select().from(artists);
    return {
      searching: this.searching,
      photos: rows.flatMap(({ key, photo, thumb, credit }) =>
        photo && thumb && credit ? [{ artist: key, photo: photoUrl(photo), thumb: photoUrl(thumb), credit }] : [],
      ),
    };
  }

  protected async work(): Promise<void> {
    const { db } = this.options;
    const tried = new Set<string>();
    let failures = 0;
    this.searching = true;
    try {
      while (!this.stopped && failures < GIVE_UP_AFTER) {
        // Asked again each time: records come and go during a long search.
        const next = this.failed.last(await this.waiting(), ({ key }) => key).find(({ key }) => !tried.has(key));
        if (!next) return;
        const { key, records } = next;
        tried.add(key);
        // From before the search: details that arrive during it weren't used.
        const checkedAt = new Date().toISOString();
        try {
          const row = { ...((await this.find(records)) ?? { photo: null, thumb: null, credit: null }), checkedAt };
          await db
            .insert(artists)
            .values({ key, ...row })
            .onConflictDoUpdate({ target: artists.key, set: row });
          failures = 0;
          this.failed.delete(key);
        } catch (err) {
          failures++;
          this.failed.add(key);
          log.warn(`No answer yet about a photo of an artist with ${records.length} records: ${errorMessage(err)}`);
        }
      }
    } finally {
      this.searching = false;
    }
  }

  /** The artists still to look for, with their records, newest first. Those with the most records are at the top of the app's list, so they go first. */
  private async waiting(): Promise<{ key: string; records: Release[] }[]> {
    const checked = new Map((await this.options.db.select().from(artists)).map((row) => [row.key, row]));
    return [...(await this.collected())]
      .map(([key, records]) => ({ key, records }))
      .filter(({ key, records }) => {
        const row = checked.get(key);
        // A new record, or new details of an imported one, can tell who they are when the others couldn't.
        return !row || (row.photo === null && records.some(({ fetchedAt }) => fetchedAt > row.checkedAt));
      })
      .sort((a, b) => b.records.length - a.records.length);
  }

  /** The records in the collection by artist, newest first. */
  private async collected(): Promise<Map<string, Release[]>> {
    const { db } = this.options;
    const { source, sourceId, albumId, barcodes, artist, title, fetchedAt } = releases;
    return groupByArtist(
      await db
        .select({ source, sourceId, albumId, barcodes, artist, title, fetchedAt })
        .from(releases)
        .where(exists(db.select({ id: copies.id }).from(copies).where(eq(copies.releaseId, releases.id))))
        .orderBy(desc(releases.id)),
    );
  }

  private async find(records: Release[]): Promise<Found | null> {
    const { store, wikimedia, fetch } = this.options;
    const download = (url: string) => downloadPicture(url, { from: "Wikimedia", maxBytes: MAX_BYTES, png: true, fetch });
    const artist = await this.identify(records);
    if (!artist) return null;
    for await (const name of this.photoNames(artist)) {
      const found = await wikimedia.photo(name);
      const large = found && (await download(found.url));
      // Not a photo, or deleted. There can be another.
      if (!large) continue;
      const small = found.thumbUrl === found.url ? null : await download(found.thumbUrl);
      const photo = await store.save(large);
      return { photo, thumb: small ? await store.save(small) : photo, credit: found.credit };
    }
    return null;
  }

  /** Who made these records, as MusicBrainz' ID. The first one, when several made them together. */
  private async identify(records: Release[]): Promise<string | null> {
    const { musicBrainz } = this.options;
    for (const record of records.slice(0, RECORDS_TO_TRY)) {
      for await (const subject of linkedSubjects(musicBrainz, record)) {
        const artist = await musicBrainz.artistOf(subject);
        if (artist) return artist;
      }
      // By name only when every album with this one is by the same person.
      const artist = await musicBrainz.artistOfAlbum(record.artist, record.title);
      if (artist) return artist;
    }
    return null;
  }

  /** The photos of an artist on Commons: MusicBrainz' own choice, then Wikidata's. */
  private async *photoNames(artist: string): AsyncGenerator<string> {
    const { musicBrainz, wikimedia } = this.options;
    const { images, wikidataId } = await musicBrainz.artistLinks(artist);
    const chosen = images.map(commonsPhotoName).filter((name) => name !== null);
    yield* chosen;
    const other = wikidataId && (await wikimedia.photoOf(wikidataId));
    if (other && !chosen.includes(other)) yield other;
  }
}
