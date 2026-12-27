import { type AlbumPressing, barcodeDigits, barcodeForms, type Pressing, z } from "@vinylkrate/shared";
import { commaList, list, opt, SourceClient, SourceError, type SourceOptions, yearOf } from "./client.ts";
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
const searchAnswer = z.object({ results: list(searchHit) });

const versionsAnswer = z.object({
  versions: list(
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

const track = z.object({ position: opt(z.string()), title: z.string(), duration: opt(z.string()) });
const releaseAnswer = z.object({
  id: z.number(),
  title: z.string(),
  artists: list(z.object({ name: z.string(), anv: opt(z.string()), join: opt(z.string()) })),
  extraartists: list(z.object({ name: z.string(), anv: opt(z.string()), role: opt(z.string()) })),
  labels: list(z.object({ name: z.string(), catno: opt(z.string()) })),
  formats: list(z.object({ name: opt(z.string()), qty: opt(z.string()), text: opt(z.string()), descriptions: list(z.string()) })),
  genres: list(z.string()),
  year: opt(z.number()),
  country: opt(z.string()),
  master_id: opt(z.number()),
  identifiers: list(z.object({ type: z.string(), value: z.string(), description: opt(z.string()) })),
  tracklist: list(track.extend({ sub_tracks: list(track) })),
  images: list(z.object({ type: opt(z.string()), uri: opt(z.string()) })),
});
type ReleaseAnswer = z.infer<typeof releaseAnswer>;

/** Discogs numbers artists that share a name ("Nirvana (2)") and marks spelling variants with a star. */
const cleanName = (name: string) => name.replace(/ \(\d+\)$/, "").replace(/\*$/, "");
/** What Discogs writes when there is no catalog number. */
const cleanNumber = (number: string | null | undefined) => (!number || number.toLowerCase() === "none" ? null : number);
/** "0" and spacer pictures stand for "none". */
const albumId = (id: number | null | undefined) => (id ? String(id) : null);
const picture = (url: string | null | undefined) => (url?.startsWith("https://") && !url.includes("spacer.gif") ? url : null);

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
  async username(): Promise<string> {
    const answer = z.object({ username: z.string() }).safeParse(await this.get("/oauth/identity"));
    if (!answer.success) throw new SourceError("Discogs didn't say whose token this is");
    return answer.data.username;
  }

  async searchText(text: string): Promise<Pressing[]> {
    // The general search mixes everything, so ask for the number by itself too: those come first.
    const searches: Record<string, string>[] = looksLikeNumber(text) ? [{ catno: text }, { q: text }] : [{ q: text }];
    const found = await Promise.all(searches.map((search) => this.search(search)));
    return [...new Map(found.flat().map((p) => [p.sourceId, p])).values()];
  }

  async searchBarcode(barcode: string): Promise<Pressing[]> {
    for (const form of barcodeForms(barcode)) {
      const found = await this.search({ barcode: form });
      if (found.length > 0) return found;
    }
    return [];
  }

  /** Every vinyl pressing of an album, up to 100. */
  async pressings(album: string): Promise<AlbumPressing[]> {
    const answer = versionsAnswer.safeParse(await this.get(`/masters/${encodeURIComponent(album)}/versions`, { format: "Vinyl", per_page: "100" }));
    if (!answer.success) return [];
    return answer.data.versions.map((v) => ({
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

  async release(id: string): Promise<Release | null> {
    const r = await this.fetchRelease(id);
    if (!r) return null;
    return {
      source: "discogs",
      sourceId: String(r.id),
      albumId: albumId(r.master_id),
      title: r.title,
      artist: artistNames(r.artists) || "Unknown artist",
      label: r.labels[0] ? cleanName(r.labels[0].name) : null,
      catalogNumber: cleanNumber(r.labels[0]?.catno),
      year: yearOf(r.year),
      country: r.country || null,
      format: commaList(r.formats.flatMap(formatParts)),
      genres: r.genres,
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
  async cover(id: string): Promise<string | null> {
    const images = (await this.fetchRelease(id))?.images ?? [];
    return picture((images.find((i) => i.type === "primary") ?? images[0])?.uri);
  }

  private async fetchRelease(id: string): Promise<ReleaseAnswer | null> {
    const json = await this.get(`/releases/${encodeURIComponent(id)}`);
    if (json === null) return null;
    const answer = releaseAnswer.safeParse(json);
    if (!answer.success) throw new SourceError("Discogs sent something VinylKrate can't read");
    return answer.data;
  }

  private async search(params: Record<string, string>): Promise<Pressing[]> {
    const answer = searchAnswer.safeParse(await this.get("/database/search", { ...params, type: "release", format: "Vinyl", per_page: "50" }));
    if (!answer.success) return [];
    return answer.data.results.map((hit) => {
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

  private async get(path: string, params: Record<string, string> = {}): Promise<unknown> {
    const url = new URL(path, API);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    try {
      return await this.client.get(url);
    } catch (err) {
      if (err instanceof SourceError && err.answered === 401) throw new SourceError("Discogs doesn't accept your token. Check it in Settings.", 401);
      throw err;
    }
  }
}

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
