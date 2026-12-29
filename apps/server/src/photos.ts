import { type ArtistPhotos, artistKey, isSomeone } from "@vinylkrate/shared";
import { eq, exists, inArray } from "drizzle-orm";
import { oneAtATime } from "./background.ts";
import { type CoverStore, coverSubjects, downloadPicture } from "./covers.ts";
import type { Db } from "./db/client.ts";
import { artists, copies, releases } from "./db/schema.ts";
import { errorMessage } from "./errors.ts";
import { log } from "./log.ts";
import type { MusicBrainz } from "./sources/musicbrainz.ts";
import { commonsPhotoName, type Wikimedia } from "./sources/wikimedia.ts";
import { HOUR } from "./time.ts";

type Release = typeof releases.$inferSelect;
type Found = Pick<typeof artists.$inferInsert, "photo" | "thumb" | "credit">;

/** How many of someone's records to look up to learn who they are. */
const RECORDS_TO_TRY = 3;
/** After this many failures in a row a source is down or busy, not the artist odd. */
const GIVE_UP_AFTER = 3;
/** Real ones are about a tenth of this. */
const MAX_BYTES = 10 * 1024 * 1024;

const photoUrl = (name: string) => `/api/artists/photos/${name}`;

export interface PhotoFinderOptions {
  db: Db;
  store: CoverStore;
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
export class PhotoFinder {
  private readonly options: PhotoFinderOptions;
  /** Looks for every photo still to do. Never rejects. */
  readonly run = oneAtATime("Looking for artist photos", () => this.findAll());
  private searching = false;
  private timer: NodeJS.Timeout | null = null;
  private stopped = false;

  constructor(options: PhotoFinderOptions) {
    this.options = options;
  }

  /** Cleans up after deleted records, then looks now and every hour. */
  start(): void {
    void this.removeUnused()
      .catch((err: unknown) => log.warn(`Couldn't clean up old artist photos: ${errorMessage(err)}`))
      // Not at the same time: a new photo is a file first and in the database after.
      .then(() => this.run());
    this.timer = setInterval(() => void this.run(), HOUR);
    this.timer.unref();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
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

  private async findAll(): Promise<void> {
    const { db } = this.options;
    const tried = new Set<string>();
    let failures = 0;
    this.searching = true;
    try {
      while (!this.stopped && failures < GIVE_UP_AFTER) {
        // Asked again each time: records come and go during a long search.
        const next = (await this.waiting()).find(({ key }) => !tried.has(key));
        if (!next) return;
        const { key, records } = next;
        tried.add(key);
        try {
          const found: Found = (await this.find(records)) ?? { photo: null, thumb: null, credit: null };
          const row = { ...found, newestReleaseId: records[0]!.id, checkedAt: new Date().toISOString() };
          await db
            .insert(artists)
            .values({ key, ...row })
            .onConflictDoUpdate({ target: artists.key, set: row });
          failures = 0;
        } catch (err) {
          failures++;
          log.warn(`No answer yet about a photo of the artist of record ${records[0]!.id}: ${errorMessage(err)}`);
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
        return !row || (row.photo === null && records[0]!.id > row.newestReleaseId);
      })
      .sort((a, b) => b.records.length - a.records.length);
  }

  /** The records in the collection by artist, newest first. */
  private async collected(): Promise<Map<string, Release[]>> {
    const { db } = this.options;
    const rows = await db
      .select()
      .from(releases)
      .where(exists(db.select({ id: copies.id }).from(copies).where(eq(copies.releaseId, releases.id))));
    return Map.groupBy(
      rows.filter(({ artist }) => isSomeone(artist)).sort((a, b) => b.id - a.id),
      ({ artist }) => artistKey(artist),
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
      for await (const subject of coverSubjects(musicBrainz, record)) {
        const artist = await musicBrainz.artistOf(subject);
        if (artist) return artist;
      }
      // Several albums with one name can still all be theirs.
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

  private async removeUnused(): Promise<void> {
    const { db, store } = this.options;
    const collected = await this.collected();
    const rows = await db.select().from(artists);
    const gone = rows.filter(({ key }) => !collected.has(key)).map(({ key }) => key);
    // In parts: SQLite takes only so many values at a time.
    for (let i = 0; i < gone.length; i += 500) await db.delete(artists).where(inArray(artists.key, gone.slice(i, i + 500)));
    const kept = rows.filter(({ key }) => collected.has(key));
    await store.keepOnly(new Set(kept.flatMap(({ photo, thumb }) => [photo, thumb]).filter((name) => name !== null)));
  }
}
