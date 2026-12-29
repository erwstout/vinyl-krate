import { type AlbumPressing, barcodeDigits, barcodeForms, type Pressing, z } from "@vinylkrate/shared";
import { commaList, items, list, opt, PartialAnswer, SourceClient, SourceError, type SourceOptions, yearOf } from "./client.ts";
import type { Release } from "./types.ts";

const API = "https://api.discogs.com";
/** Discogs allows 60 calls a minute with a token. */
const MIN_INTERVAL_MS = 1050;

const searchHit = z.object({
  id: z.number(),
  title: z.string(),
  year: opt(z.string()),
  country: opt(z.string()),
  label: list(z.string()),
  catno: opt(z.string()),
  barcode: list(z.string()),
  format: list(z.string()),
  /** The same formats, with free text such as the vinyl's color. */
  formats: list(z.object({ text: opt(z.string()) })),
  master_id: opt(z.number()),
  thumb: opt(z.string()),
  cover_image: opt(z.string()),
});
const searchAnswer = z.object({ results: items(searchHit) });

const versionsAnswer = z.object({
  versions: items(
    z.object({
      id: z.number(),
      title: z.string(),
      label: opt(z.string()),
      catno: opt(z.string()),
      released: opt(z.string()),
      country: opt(z.string()),
      format: opt(z.string()),
      thumb: opt(z.string()),
    }),
  ),
});

const formats = list(z.object({ name: opt(z.string()), qty: opt(z.string()), text: opt(z.string()), descriptions: list(z.string()) }));
const artists = list(z.object({ id: opt(z.number()), name: z.string(), anv: opt(z.string()), join: opt(z.string()) }));
const labels = list(z.object({ name: z.string(), catno: opt(z.string()) }));

const images = list(z.object({ type: opt(z.string()), uri: opt(z.string()) }));

const track = z.object({ position: opt(z.string()), title: z.string(), duration: opt(z.string()) });
const releaseAnswer = z.object({
  id: z.number(),
  title: z.string(),
  artists,
  extraartists: list(z.object({ name: z.string(), anv: opt(z.string()), role: opt(z.string()) })),
  labels,
  formats,
  genres: list(z.string()),
  year: opt(z.number()),
  country: opt(z.string()),
  master_id: opt(z.number()),
  identifiers: list(z.object({ type: z.string(), value: z.string(), description: opt(z.string()) })),
  tracklist: list(track.extend({ sub_tracks: list(track) })),
  images,
});
type ReleaseAnswer = z.infer<typeof releaseAnswer>;

const collectionItem = z.object({
  instance_id: z.number().int(),
  folder_id: opt(z.number()),
  rating: opt(z.number()),
  date_added: opt(z.string()),
  notes: list(z.object({ field_id: z.number(), value: z.string() })),
  basic_information: z.object({
    id: z.number().int().positive(),
    title: z.string(),
    year: opt(z.number()),
    master_id: opt(z.number()),
    artists,
    labels,
    formats,
    genres: list(z.string()),
    thumb: opt(z.string()),
  }),
});
const collectionAnswer = z.object({ pagination: z.object({ pages: z.number(), items: z.number() }), releases: items(collectionItem) });
const named = z.object({ id: z.number(), name: z.string() });
const fieldsAnswer = z.object({ fields: items(named) });
const foldersAnswer = z.object({ folders: items(named) });

/** One copy in someone's Discogs collection. */
export interface CollectionItem {
  instanceId: number;
  /** The pressing, as far as the collection's list describes it: no tracks, barcodes or country. */
  release: Release;
  /** What kinds of media it is: "Vinyl", "CD". */
  media: string[];
  thumb: string | null;
  folderId: number | null;
  /** 1 to 5, or null. */
  rating: number | null;
  /** ISO time. */
  addedAt: string | null;
  /** What the owner wrote in each field. */
  fields: { id: number; value: string }[];
}
export interface CollectionPage {
  pages: number;
  /** In the whole collection. */
  total: number;
  items: CollectionItem[];
}
/** The names of what the owner can fill in, and of their folders, by ID. */
export interface CollectionNames {
  fields: Map<number, string>;
  folders: Map<number, string>;
}

/** Discogs numbers artists that share a name ("Nirvana (2)") and marks spelling variants with a star. */
const cleanName = (name: string) => name.replace(/ \(\d+\)$/, "").replace(/\*$/, "");
/** What Discogs writes when there is no catalog number. */
const cleanNumber = (number: string | null | undefined) => (!number || number.toLowerCase() === "none" ? null : number);
/** "0" and spacer pictures stand for "none". */
const albumId = (id: number | null | undefined) => (id ? String(id) : null);
const picture = (url: string | null | undefined) => (url?.startsWith("https://") && !url.includes("spacer.gif") ? url : null);
const mainPicture = (all: z.infer<typeof images> = []) => picture((all.find((i) => i.type === "primary") ?? all[0])?.uri);

const artistNames = (artists: ReleaseAnswer["artists"]) =>
  artists
    .map(({ name, anv, join }, i) => {
      const shown = cleanName(anv || name);
      if (i === artists.length - 1) return shown;
      return !join || join === "," ? `${shown}, ` : `${shown} ${join} `;
    })
    .join("");

/** Looks records up on Discogs, with the owner's token. */
export class Discogs {
  private readonly client: SourceClient;

  constructor(token: string, options: SourceOptions = {}) {
    this.client = new SourceClient({ name: "Discogs", minIntervalMs: MIN_INTERVAL_MS, ...options, headers: { Authorization: `Discogs token=${token}` } });
  }

  /** Whose token this is. Throws when Discogs doesn't accept it. */
  async username(signal?: AbortSignal): Promise<string> {
    const answer = await this.get(z.object({ username: z.string() }), "/oauth/identity", {}, signal);
    if (!answer) throw new SourceError("Discogs didn't say whose token this is");
    return answer.username;
  }

  /** Throws a PartialAnswer when only one of its searches got one. */
  async searchText(text: string, signal?: AbortSignal): Promise<Pressing[]> {
    // The general search mixes everything, so ask for the number by itself too: those come first.
    const searches: Record<string, string>[] = looksLikeNumber(text) ? [{ catno: text }, { q: text }] : [{ q: text }];
    const answers = await Promise.allSettled(searches.map((search) => this.search(search, signal)));
    const all = answers.flatMap((answer) => (answer.status === "fulfilled" ? answer.value : []));
    const found = [...new Map(all.map((p) => [p.sourceId, p])).values()];
    const failed = answers.find((answer) => answer.status === "rejected");
    if (failed) throw found.length > 0 && failed.reason instanceof SourceError ? new PartialAnswer(found, failed.reason) : failed.reason;
    return found;
  }

  async searchBarcode(barcode: string, signal?: AbortSignal): Promise<Pressing[]> {
    for (const form of barcodeForms(barcode)) {
      const found = await this.search({ barcode: form }, signal);
      if (found.length > 0) return found;
    }
    return [];
  }

  /** Every vinyl pressing of an album, up to 100. */
  async pressings(album: string, signal?: AbortSignal): Promise<AlbumPressing[]> {
    const answer = await this.get(versionsAnswer, `/masters/${encodeURIComponent(album)}/versions`, { format: "Vinyl", per_page: "100" }, signal);
    return (answer?.versions ?? []).map((v) => ({
      source: "discogs",
      sourceId: String(v.id),
      albumId: album,
      title: v.title,
      label: v.label ? cleanName(v.label) : null,
      catalogNumber: cleanNumber(v.catno),
      year: yearOf(v.released),
      country: v.country || null,
      format: v.format || null,
      barcodes: [],
      thumb: picture(v.thumb),
      cover: null,
    }));
  }

  async release(id: string, signal?: AbortSignal): Promise<Release | null> {
    const r = await this.fetchRelease(id, signal);
    if (!r) return null;
    return {
      ...basics(r),
      country: r.country || null,
      barcodes: [...new Set(r.identifiers.filter((i) => i.type === "Barcode").map((i) => barcodeDigits(i.value)))].filter((code) => code.length >= 8),
      tracks: r.tracklist.flatMap((t) => [t, ...t.sub_tracks]).map((t) => ({ position: t.position ?? "", title: t.title, duration: t.duration ?? "" })),
      details: [
        ...r.identifiers
          .filter((i) => i.type === "Matrix / Runout")
          .slice(0, 4)
          .map((i) => ({ label: i.description ? `Matrix, ${i.description}` : "Matrix", value: i.value })),
        ...producers(r.extraartists),
      ],
    };
  }

  /** The front cover's address at Discogs. Its terms don't let VinylKrate keep the picture. */
  async cover(id: string, signal?: AbortSignal): Promise<string | null> {
    return mainPicture((await this.fetchRelease(id, signal))?.images);
  }

  /** The address of a photo of who made this pressing, the first when there are several. Not for keeping either. */
  async artistPhoto(releaseId: string, signal?: AbortSignal): Promise<string | null> {
    const artist = (await this.fetchRelease(releaseId, signal))?.artists[0]?.id;
    if (!artist) return null;
    return mainPicture((await this.get(z.object({ images }), `/artists/${artist}`, {}, signal))?.images);
  }

  /** When an album first came out. */
  async originalYear(album: string, signal?: AbortSignal): Promise<number | null> {
    return yearOf((await this.get(z.object({ year: opt(z.number()) }), `/masters/${encodeURIComponent(album)}`, {}, signal))?.year);
  }

  /** The names someone's collection uses. */
  async collectionNames(username: string): Promise<CollectionNames> {
    const path = `/users/${encodeURIComponent(username)}/collection`;
    const [fields, folders] = await Promise.all([this.get(fieldsAnswer, `${path}/fields`), this.get(foldersAnswer, `${path}/folders`)]);
    if (!fields || !folders) throw noCollection(username);
    const byId = (all: z.infer<typeof named>[]) => new Map(all.map(({ id, name }) => [id, name]));
    return { fields: byId(fields.fields), folders: byId(folders.folders) };
  }

  /** Up to 100 copies of someone's collection, oldest first. Pages count from 1. */
  async collectionPage(username: string, page: number): Promise<CollectionPage> {
    // Folder 0 is all of them.
    const path = `/users/${encodeURIComponent(username)}/collection/folders/0/releases`;
    const answer = await this.get(collectionAnswer, path, { page: String(page), per_page: "100", sort: "added", sort_order: "asc" });
    if (!answer) throw noCollection(username);
    return {
      pages: answer.pagination.pages,
      total: answer.pagination.items,
      items: answer.releases.map((item) => ({
        instanceId: item.instance_id,
        release: { ...basics(item.basic_information), country: null, barcodes: [], tracks: [], details: [] },
        media: item.basic_information.formats.flatMap(({ name }) => name ?? []),
        thumb: picture(item.basic_information.thumb),
        folderId: item.folder_id ?? null,
        rating: item.rating || null,
        addedAt: isoTime(item.date_added),
        fields: item.notes.map(({ field_id, value }) => ({ id: field_id, value })),
      })),
    };
  }

  private fetchRelease(id: string, signal?: AbortSignal): Promise<ReleaseAnswer | null> {
    return this.get(releaseAnswer, `/releases/${encodeURIComponent(id)}`, {}, signal);
  }

  private async search(params: Record<string, string>, signal?: AbortSignal): Promise<Pressing[]> {
    const answer = await this.get(searchAnswer, "/database/search", { ...params, type: "release", format: "Vinyl", per_page: "50" }, signal);
    return (answer?.results ?? []).map((hit) => {
      // "Artist - Title" is all a search says.
      const [artist, ...title] = hit.title.split(" - ");
      return {
        source: "discogs",
        sourceId: String(hit.id),
        albumId: albumId(hit.master_id),
        title: title.join(" - ") || hit.title,
        artist: title.length > 0 ? cleanName(artist!) : "Unknown artist",
        label: hit.label[0] ? cleanName(hit.label[0]) : null,
        catalogNumber: cleanNumber(hit.catno),
        year: yearOf(hit.year),
        country: hit.country || null,
        format: commaList([...hit.format.filter((f) => f !== "Vinyl"), ...hit.formats.map((f) => f.text)]),
        barcodes: hit.barcode.map(barcodeDigits).filter((code) => code.length >= 8),
        thumb: picture(hit.thumb),
        cover: picture(hit.cover_image),
      };
    });
  }

  private async get<T extends z.ZodType>(schema: T, path: string, params: Record<string, string> = {}, signal?: AbortSignal): Promise<z.output<T> | null> {
    const url = new URL(path, API);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    try {
      return await this.client.get(url, schema, signal);
    } catch (err) {
      if (err instanceof SourceError && err.answered === 401) throw new SourceError("Discogs doesn't accept your token. Check it in Settings.", 401);
      throw err;
    }
  }
}

const noCollection = (username: string) => new SourceError(`Discogs has no collection for ${username}`, 404);

/** What a pressing's own page and the collection's list both say. */
const basics = (r: z.infer<typeof collectionItem>["basic_information"] | ReleaseAnswer): Omit<Release, "country" | "barcodes" | "tracks" | "details"> => ({
  source: "discogs",
  sourceId: String(r.id),
  albumId: albumId(r.master_id),
  title: r.title,
  artist: artistNames(r.artists) || "Unknown artist",
  label: r.labels[0] ? cleanName(r.labels[0].name) : null,
  catalogNumber: cleanNumber(r.labels[0]?.catno),
  year: yearOf(r.year),
  format: commaList(r.formats.flatMap(formatParts)),
  genres: r.genres,
});

/** Discogs writes times with its own time zone. Null when it isn't a time. */
const isoTime = (text: string | null | undefined): string | null => {
  const time = new Date(text ?? "");
  return Number.isNaN(time.getTime()) ? null : time.toISOString();
};

/** "FTH-1021" or "ZIP 14 UK": short, with a digit. Titles that fit cost one extra call. */
const looksLikeNumber = (text: string) => /\d/.test(text) && text.length <= 24 && text.split(/\s+/).length <= 3;

/** ["2 discs", "LP", "Album", "Pink"]. "Vinyl" itself goes without saying. */
function formatParts({ name, qty, text, descriptions }: ReleaseAnswer["formats"][number]): (string | null | undefined)[] {
  return [Number(qty) > 1 && name === "Vinyl" ? `${qty} discs` : null, name === "Vinyl" ? null : name, ...descriptions, text];
}

function producers(artists: ReleaseAnswer["extraartists"]) {
  const names = commaList(
    artists.filter(({ role }) => role?.split(", ").some((r) => /^(Producer|Produced by)\b/i.test(r))).map(({ name, anv }) => cleanName(anv || name)),
  );
  return names ? [{ label: "Producer", value: names }] : [];
}
