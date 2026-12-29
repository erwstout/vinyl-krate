import { sortName } from "./matching.ts";
import { z } from "./zod.ts";

/** The same for every way of writing an artist's name: "The Dialtones" and "dialtones". */
export const artistKey = sortName;

/** What sources write when a record isn't by anyone in particular. */
const nobody = new Set(["various", "various artists", "unknown artist"]);

/** Whether a record's artist is someone who can have a page and a photo. */
export const isSomeone = (artist: string): boolean => !nobody.has(artistKey(artist));

/** Who made a photo and what they allow. Free licenses ask for this beside it. */
export const photoCreditSchema = z.object({
  author: z.string().nullable(),
  /** "CC BY-SA 4.0". */
  license: z.string().nullable(),
  licenseUrl: z.string().nullable(),
  /** The photo's page on Wikimedia Commons. */
  pageUrl: z.string(),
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
