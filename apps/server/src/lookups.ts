import type { Album, AlbumPressing, DiscogsStatus, LookupResult, LookupSource, Pressing } from "@vinylkrate/shared";
import type { Db } from "./db/client.ts";
import { AppError, errorMessage } from "./errors.ts";
import { deleteSetting, getSetting, setSetting } from "./settings.ts";
import { PartialAnswer, SourceError, type SourceOptions } from "./sources/client.ts";
import { Discogs } from "./sources/discogs.ts";
import { MusicBrainz } from "./sources/musicbrainz.ts";
import type { Release } from "./sources/types.ts";

/** Less than the phone waits (15 seconds), so it hears what went wrong. */
const DEADLINE_MS = 12_000;
/** Discogs' part of that, so there is time left to ask MusicBrainz. */
const DISCOGS_DEADLINE_MS = 7_000;

/** Ends when the phone is about to stop waiting for its answer. */
export const lookupDeadline = (): AbortSignal => AbortSignal.timeout(DEADLINE_MS);

const NO_TOKEN = "Add your Discogs token in Settings to search Discogs too.";

interface OwnDiscogs {
  discogs: Discogs;
  username: string;
}

/** Looks records up: on Discogs first, on MusicBrainz when Discogs can't help. */
export class Lookups {
  readonly musicBrainz: MusicBrainz;
  private readonly db: Db;
  private readonly options: SourceOptions;
  /** Kept while the token stays the same, so all calls share one queue. */
  private cached: { token: string; discogs: Discogs } | null = null;

  constructor(db: Db, options: SourceOptions = {}) {
    this.db = db;
    this.options = options;
    this.musicBrainz = new MusicBrainz(options);
  }

  searchText(text: string, signal: AbortSignal = lookupDeadline()): Promise<LookupResult> {
    return this.search((source, until) => source.searchText(text, until), signal);
  }

  searchBarcode(barcode: string, signal: AbortSignal = lookupDeadline()): Promise<LookupResult> {
    return this.search((source, until) => source.searchBarcode(barcode, until), signal);
  }

  /** Every vinyl pressing of an album. */
  async pressings(source: LookupSource, albumId: string, signal: AbortSignal = lookupDeadline()): Promise<AlbumPressing[]> {
    return (await this.from(source)).pressings(albumId, signal);
  }

  async release(source: LookupSource, id: string, signal: AbortSignal = lookupDeadline()): Promise<Release> {
    const release = await (await this.from(source)).release(id, signal);
    if (!release) throw new AppError("This pressing isn't there any more. Search for it again.", 404);
    return release;
  }

  /** All about a Discogs pressing, for work nobody is waiting for. Null when Discogs doesn't have it any more. */
  async discogsRelease(id: string): Promise<Release | null> {
    return (await this.requireDiscogs()).release(id);
  }

  /** When an album first came out, for work nobody is waiting for. Null when the source doesn't know. */
  async originalYear(source: LookupSource, albumId: string): Promise<number | null> {
    return (await this.from(source)).originalYear(albumId);
  }

  /** Discogs with the owner's token, and who that is. */
  async ownDiscogs(): Promise<OwnDiscogs> {
    const own = await this.savedDiscogs();
    if (!own) throw new AppError(NO_TOKEN, 409);
    return own;
  }

  /** The front cover's address at Discogs, or null without a token. */
  async discogsCover(id: string, signal: AbortSignal = lookupDeadline()): Promise<string | null> {
    return (await this.discogs())?.cover(id, signal) ?? null;
  }

  /** The address at Discogs of a photo of who made this pressing, or null without a token. */
  async discogsArtistPhoto(releaseId: string, signal: AbortSignal = lookupDeadline()): Promise<string | null> {
    return (await this.discogs())?.artistPhoto(releaseId, signal) ?? null;
  }

  async discogsStatus(): Promise<DiscogsStatus> {
    return { username: (await getSetting(this.db, "discogs"))?.username ?? null };
  }

  /** Checks the token with Discogs, then saves it. */
  async saveDiscogsToken(token: string): Promise<DiscogsStatus> {
    const discogs = new Discogs(token, this.options);
    const username = await discogs.username(lookupDeadline()).catch((err: unknown) => {
      if (err instanceof SourceError && err.answered === 401) throw new AppError("Discogs doesn't accept this token", 400);
      throw err;
    });
    await setSetting(this.db, "discogs", { token, username });
    this.cached = { token, discogs };
    return { username };
  }

  async removeDiscogsToken(): Promise<void> {
    await deleteSetting(this.db, "discogs");
    this.cached = null;
  }

  private async search(find: (source: Discogs | MusicBrainz, until: AbortSignal) => Promise<Pressing[]>, signal: AbortSignal): Promise<LookupResult> {
    const discogs = await this.discogs();
    let problem = discogs ? null : NO_TOKEN;
    if (discogs) {
      try {
        const found = await find(discogs, AbortSignal.any([signal, AbortSignal.timeout(DISCOGS_DEADLINE_MS)]));
        if (found.length > 0) return { source: "discogs", albums: toAlbums(found), problem };
      } catch (err) {
        if (!(err instanceof SourceError)) throw err;
        problem = errorMessage(err);
        if (err instanceof PartialAnswer) return { source: "discogs", albums: toAlbums(err.found), problem };
      }
    }
    try {
      return { source: "musicbrainz", albums: toAlbums(await find(this.musicBrainz, signal)), problem };
    } catch (err) {
      // Discogs did answer: it just had nothing.
      if (discogs && !problem && err instanceof SourceError) return { source: "discogs", albums: [], problem: errorMessage(err) };
      throw err;
    }
  }

  private async discogs(): Promise<Discogs | null> {
    return (await this.savedDiscogs())?.discogs ?? null;
  }

  private async savedDiscogs(): Promise<OwnDiscogs | null> {
    const saved = await getSetting(this.db, "discogs");
    if (!saved) return null;
    if (this.cached?.token !== saved.token) this.cached = { token: saved.token, discogs: new Discogs(saved.token, this.options) };
    return { discogs: this.cached.discogs, username: saved.username };
  }

  private async from(source: LookupSource): Promise<Discogs | MusicBrainz> {
    return source === "discogs" ? this.requireDiscogs() : this.musicBrainz;
  }

  private async requireDiscogs(): Promise<Discogs> {
    return (await this.ownDiscogs()).discogs;
  }
}

/** Puts pressings of the same album together, in the order they were found. */
export function toAlbums(pressings: Pressing[]): Album[] {
  const albums = new Map<string, Album>();
  for (const pressing of pressings) {
    const { source, albumId, sourceId, title, artist } = pressing;
    const key = albumId ? `album ${albumId}` : `pressing ${sourceId}`;
    const album = albums.get(key);
    if (album) album.pressings.push(pressing);
    else albums.set(key, { source, albumId, title, artist, pressings: [pressing] });
  }
  return [...albums.values()];
}
