import type { Album, AlbumPressing, DiscogsStatus, LookupResult, LookupSource, Pressing } from "@vinylkrate/shared";
import type { Db } from "./db/client.ts";
import { AppError, errorMessage } from "./errors.ts";
import { deleteSetting, getSetting, setSetting } from "./settings.ts";
import { SourceError, type SourceOptions } from "./sources/client.ts";
import { Discogs } from "./sources/discogs.ts";
import { MusicBrainz } from "./sources/musicbrainz.ts";
import type { Release } from "./sources/types.ts";

const NO_TOKEN = "Add your Discogs token in Settings to search Discogs too.";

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

  searchText(text: string): Promise<LookupResult> {
    return this.search((source) => source.searchText(text));
  }

  searchBarcode(barcode: string): Promise<LookupResult> {
    return this.search((source) => source.searchBarcode(barcode));
  }

  /** Every vinyl pressing of an album. */
  async pressings(source: LookupSource, albumId: string): Promise<AlbumPressing[]> {
    return (source === "discogs" ? await this.requireDiscogs() : this.musicBrainz).pressings(albumId);
  }

  async release(source: LookupSource, id: string): Promise<Release> {
    const release = await (source === "discogs" ? await this.requireDiscogs() : this.musicBrainz).release(id);
    if (!release) throw new AppError("This pressing isn't there any more. Search for it again.", 404);
    return release;
  }

  /** The front cover's address at Discogs, or null without a token. */
  async discogsCover(id: string): Promise<string | null> {
    return (await this.discogs())?.cover(id) ?? null;
  }

  async discogsStatus(): Promise<DiscogsStatus> {
    return { username: (await getSetting(this.db, "discogs"))?.username ?? null };
  }

  /** Checks the token with Discogs, then saves it. */
  async saveDiscogsToken(token: string): Promise<DiscogsStatus> {
    const discogs = new Discogs(token, this.options);
    const username = await discogs.username().catch((err: unknown) => {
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

  private async search(find: (source: Discogs | MusicBrainz) => Promise<Pressing[]>): Promise<LookupResult> {
    const discogs = await this.discogs();
    let discogsProblem = discogs ? null : NO_TOKEN;
    if (discogs) {
      try {
        const found = await find(discogs);
        if (found.length > 0) return { source: "discogs", albums: toAlbums(found), discogsProblem };
      } catch (err) {
        if (!(err instanceof SourceError)) throw err;
        discogsProblem = errorMessage(err);
      }
    }
    try {
      return { source: "musicbrainz", albums: toAlbums(await find(this.musicBrainz)), discogsProblem };
    } catch (err) {
      // Discogs did answer: it just had nothing.
      if (discogs && !discogsProblem && err instanceof SourceError) return { source: "discogs", albums: [], discogsProblem };
      throw err;
    }
  }

  private async discogs(): Promise<Discogs | null> {
    const saved = await getSetting(this.db, "discogs");
    if (!saved) return null;
    if (this.cached?.token !== saved.token) this.cached = { token: saved.token, discogs: new Discogs(saved.token, this.options) };
    return this.cached.discogs;
  }

  private async requireDiscogs(): Promise<Discogs> {
    const discogs = await this.discogs();
    if (!discogs) throw new AppError(NO_TOKEN, 409);
    return discogs;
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
