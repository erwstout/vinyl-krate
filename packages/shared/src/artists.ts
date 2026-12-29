import { sortName } from "./matching.ts";
import { z } from "./zod.ts";

/**
 * The same for every way of writing an artist's name: "The Dialtones" and
 * "dialtones". The server stores photos under it and the phone finds them by
 * it, so another result for the same name loses those photos.
 */
export const artistKey = sortName;

/** What sources write when a record isn't by anyone in particular. */
const nobody = new Set(["various", "various artists", "unknown artist", "unknown", "no artist", "traditional"]);

/** Whether a record's artist is someone who can have a page and a photo. */
export const isSomeone = (artist: string): boolean => !nobody.has(artistKey(artist));

/** Records by who made them, in the order they came. Those by nobody in particular are left out. */
export function groupByArtist<T extends { artist: string }>(records: readonly T[]): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const record of records) {
    const key = artistKey(record.artist);
    if (nobody.has(key)) continue;
    const group = groups.get(key);
    if (group) group.push(record);
    else groups.set(key, [record]);
  }
  return groups;
}

/** The phone opens these, so nothing but web pages. */
const webAddress = z.url({ protocol: /^https?$/ });

/** Who made a photo and what they allow. Free licenses ask for this beside it. */
export const photoCreditSchema = z.object({
  author: z.string().nullable(),
  /** "CC BY-SA 4.0". */
  license: z.string(),
  licenseUrl: webAddress.nullable(),
  /** The photo's page on Wikimedia Commons. */
  pageUrl: webAddress,
});
export type PhotoCredit = z.infer<typeof photoCreditSchema>;

export const artistPhotoSchema = z.object({
  /** The artist's key: see artistKey. */
  artist: z.string(),
  /** Paths on VinylKrate's server: 1280 and 500 pixels wide, or less when the photo is smaller. */
  photo: z.string(),
  thumb: z.string(),
  credit: photoCreditSchema,
});
export type ArtistPhoto = z.infer<typeof artistPhotoSchema>;

export const artistPhotosSchema = z.object({
  /** The server is looking for more right now, so asking again soon is worth it. */
  searching: z.boolean(),
  photos: z.array(artistPhotoSchema),
});
export type ArtistPhotos = z.infer<typeof artistPhotosSchema>;
