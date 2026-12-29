import { albumKey, barcodeForms, type Pressing, plainText, sourceIdSchemas, z } from "@vinylkrate/shared";
import { commaList, items, list, opt, SourceClient, type SourceOptions, yearOf } from "./client.ts";
import type { Release } from "./types.ts";

const API = "https://musicbrainz.org/ws/2/";
/** MusicBrainz allows one call a second. */
const MIN_INTERVAL_MS = 1100;
/** It also turns calls away when it is busy, which passes quickly. */
const RETRIES = 5;

export const COVER_ART_ARCHIVE = "https://coverartarchive.org";

/** Checked, because IDs go into the Cover Art Archive's addresses. */
const mbid = sourceIdSchemas.musicbrainz;
const artistCredit = list(z.object({ name: z.string(), joinphrase: opt(z.string()), artist: opt(z.object({ id: mbid })) }));
const labelInfo = list(z.object({ "catalog-number": opt(z.string()), label: opt(z.object({ name: z.string() })) }));
const release = z.object({
  id: mbid,
  title: z.string(),
  disambiguation: opt(z.string()),
  date: opt(z.string()),
  country: opt(z.string()),
  barcode: opt(z.string()),
  "artist-credit": artistCredit,
  "label-info": labelInfo,
  "release-group": opt(z.object({ id: mbid })),
  media: list(z.object({ format: opt(z.string()) })),
});
type ReleaseAnswer = z.infer<typeof release>;
const searchAnswer = z.object({ releases: items(release) });

const fullRelease = release.extend({
  "release-group": opt(z.object({ id: mbid, genres: list(z.object({ name: z.string(), count: opt(z.number()) })) })),
  media: list(
    z.object({
      format: opt(z.string()),
      tracks: list(z.object({ number: opt(z.string()), title: z.string(), length: opt(z.number()) })),
    }),
  ),
});

const group = z.object({ id: mbid, title: z.string(), "primary-type": opt(z.string()), "artist-credit": artistCredit });
const groupsAnswer = z.object({ "release-groups": items(group) });
const urlAnswer = z.object({
  relations: items(z.object({ release: opt(z.object({ id: mbid })), release_group: opt(z.object({ id: mbid })) })),
});

const creditsAnswer = z.object({ "artist-credit": artistCredit });
const linksAnswer = z.object({ relations: items(z.object({ type: z.string(), ended: opt(z.boolean()), url: z.object({ resource: z.string() }) })) });
/** Stands for "Various Artists". */
const VARIOUS = "89ad4ac3-39f7-470e-963a-56509c546377";

/** Something the Cover Art Archive may have a cover for. */
export interface CoverSubject {
  type: "release" | "release-group";
  id: string;
}

const isVinyl = ({ format }: { format?: string | null }) => /vinyl/i.test(format ?? "");
const artistOf = (credit: z.infer<typeof artistCredit>) => credit.map(({ name, joinphrase }) => name + (joinphrase ?? "")).join("") || "Unknown artist";

/** In quotes, so nothing in it means anything to the search engine. */
const quoted = (text: string) => `"${text.replace(/["\\]/g, " ").trim()}"`;

/** Looks records up on MusicBrainz, which needs no account. */
export class MusicBrainz {
  private readonly client: SourceClient;

  constructor(options: SourceOptions = {}) {
    this.client = new SourceClient({ name: "MusicBrainz", minIntervalMs: MIN_INTERVAL_MS, ...options, retries: RETRIES });
  }

  searchText(text: string, signal?: AbortSignal): Promise<Pressing[]> {
    const words = text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word));
    if (words.length === 0) return Promise.resolve([]);
    return this.search(`(${words.map(quoted).join(" AND ")}) OR catno:${quoted(text)}`, signal);
  }

  searchBarcode(barcode: string, signal?: AbortSignal): Promise<Pressing[]> {
    return this.search(
      barcodeForms(barcode)
        .map((form) => `barcode:${quoted(form)}`)
        .join(" OR "),
      signal,
    );
  }

  /** Every vinyl pressing of an album, up to 100. */
  pressings(album: string, signal?: AbortSignal): Promise<Pressing[]> {
    return this.search(`rgid:${quoted(album)}`, signal);
  }

  async release(id: string, signal?: AbortSignal): Promise<Release | null> {
    const inc = "artist-credits+labels+recordings+release-groups+genres";
    const r = await this.get(fullRelease, `release/${encodeURIComponent(id)}`, { inc }, signal);
    if (!r) return null;
    // Box sets can hold CDs with the same songs.
    const discs = r.media.some(isVinyl) ? r.media.filter(isVinyl) : r.media;
    const { thumb: _thumb, cover: _cover, ...facts } = toPressing(r);
    return {
      ...facts,
      genres: (r["release-group"]?.genres ?? [])
        .sort((a, b) => (b.count ?? 0) - (a.count ?? 0))
        .slice(0, 3)
        .map(({ name }) => name.charAt(0).toUpperCase() + name.slice(1)),
      tracks: discs.flatMap((disc) => disc.tracks).map((t) => ({ position: t.number ?? "", title: t.title, duration: minutes(t.length) })),
      details: [],
    };
  }

  /** When an album first came out. */
  async originalYear(album: string): Promise<number | null> {
    return yearOf(
      (await this.get(z.object({ "first-release-date": opt(z.string()) }), `release-group/${encodeURIComponent(album)}`, {}))?.["first-release-date"],
    );
  }

  /** What MusicBrainz knows as this Discogs release or master, if someone has linked them. */
  async fromDiscogs(kind: "release" | "master", id: string): Promise<CoverSubject | null> {
    const inc = kind === "release" ? "release-rels" : "release-group-rels";
    const answer = await this.get(urlAnswer, "url", { resource: `https://www.discogs.com/${kind}/${id}`, inc });
    for (const relation of answer?.relations ?? []) {
      if (relation.release) return { type: "release", id: relation.release.id };
      if (relation.release_group) return { type: "release-group", id: relation.release_group.id };
    }
    return null;
  }

  /** The ID of who made this, the first when there are several. */
  async artistOf({ type, id }: CoverSubject): Promise<string | null> {
    const answer = await this.get(creditsAnswer, `${type}/${id}`, { inc: "artist-credits" });
    const artist = answer?.["artist-credit"][0]?.artist?.id;
    return artist && artist !== VARIOUS ? artist : null;
  }

  /** Where there may be a photo of an artist. */
  async artistLinks(id: string): Promise<{ images: string[]; wikidataId: string | null }> {
    const answer = await this.get(linksAnswer, `artist/${id}`, { inc: "url-rels" });
    const links = (type: string) => (answer?.relations ?? []).filter((r) => r.type === type && !r.ended).map((r) => r.url.resource);
    return { images: links("image"), wikidataId: /\/(Q\d+)$/.exec(links("wikidata")[0] ?? "")?.[1] ?? null };
  }

  /** The album with exactly this artist and title. Null when there are several: the wrong cover is worse than none. */
  async album(artist: string, title: string): Promise<CoverSubject | null> {
    const named = await this.albumsNamed(artist, title);
    // A single often has its album's name.
    const [only, another] = named.length > 1 ? named.filter((g) => g["primary-type"] === "Album") : named;
    return only && !another ? { type: "release-group", id: only.id } : null;
  }

  /** The ID of who made an album with exactly this artist and title. Null when several artists with this name did. */
  async artistOfAlbum(artist: string, title: string): Promise<string | null> {
    const ids = new Set((await this.albumsNamed(artist, title)).map((g) => g["artist-credit"][0]?.artist?.id));
    const [only] = ids;
    return ids.size === 1 && only ? only : null;
  }

  private async albumsNamed(artist: string, title: string): Promise<z.infer<typeof group>[]> {
    const answer = await this.get(groupsAnswer, "release-group", { query: `releasegroup:${quoted(title)} AND artist:${quoted(artist)}`, limit: "25" });
    const key = albumKey({ artist, title });
    return (answer?.["release-groups"] ?? []).filter((g) => albumKey({ artist: artistOf(g["artist-credit"]), title: g.title }) === key);
  }

  private async search(query: string, signal?: AbortSignal): Promise<Pressing[]> {
    // The star also finds '12" Vinyl'.
    const answer = await this.get(searchAnswer, "release", { query: `(${query}) AND format:*vinyl`, limit: "100" }, signal);
    return (answer?.releases ?? []).map(toPressing);
  }

  private get<T extends z.ZodType>(schema: T, path: string, params: Record<string, string>, signal?: AbortSignal): Promise<z.output<T> | null> {
    const url = new URL(path, API);
    url.search = new URLSearchParams({ ...params, fmt: "json" }).toString();
    return this.client.get(url, schema, signal);
  }
}

function toPressing(r: ReleaseAnswer): Pressing {
  const group = r["release-group"]?.id ?? null;
  const label = r["label-info"][0];
  const number = label?.["catalog-number"];
  const formats = [...new Set(r.media.map((m) => m.format).filter((f) => f != null))].map((format) => {
    const count = r.media.filter((m) => m.format === format).length;
    return count > 1 ? `${count} × ${format}` : format;
  });
  return {
    source: "musicbrainz",
    sourceId: r.id,
    albumId: group,
    title: r.title,
    artist: artistOf(r["artist-credit"]),
    label: label?.label?.name ?? null,
    // MusicBrainz writes "[none]" for records without one.
    catalogNumber: number && plainText(number) !== "none" ? number : null,
    year: yearOf(r.date),
    country: r.country || null,
    format: commaList([...formats, r.disambiguation]),
    barcodes: r.barcode ? [r.barcode] : [],
    thumb: `${COVER_ART_ARCHIVE}/release/${r.id}/front-250`,
    cover: group ? `${COVER_ART_ARCHIVE}/release-group/${group}/front-500` : `${COVER_ART_ARCHIVE}/release/${r.id}/front-500`,
  };
}

/** "4:12", or empty when unknown. */
function minutes(milliseconds: number | null | undefined): string {
  if (!milliseconds) return "";
  const seconds = Math.round(milliseconds / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
