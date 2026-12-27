import { lookupSources, pressingFactsSchema } from "./sources.ts";
import { z } from "./zod.ts";

/** One pressing, as a lookup lists it. */
export const pressingSchema = pressingFactsSchema.extend({
  source: z.enum(lookupSources),
  sourceId: z.string(),
  /** Pictures at the source, about 150 to 250 pixels and 500 or more. Not for keeping. */
  thumb: z.string().nullable(),
  cover: z.string().nullable(),
});
export type Pressing = z.infer<typeof pressingSchema>;

/** An album with the pressings of it that a lookup found, best match first. */
export const albumSchema = z.object({
  source: z.enum(lookupSources),
  albumId: z.string().nullable(),
  title: z.string(),
  artist: z.string(),
  pressings: z.array(pressingSchema).min(1),
});
export type Album = z.infer<typeof albumSchema>;

export const lookupResultSchema = z.object({
  /** Which one the albums are from: MusicBrainz stands in when Discogs can't help. */
  source: z.enum(lookupSources),
  albums: z.array(albumSchema),
  /** Why there may be more than this, for people: a source that couldn't be asked. Null when all went well. */
  problem: z.string().nullable(),
});
export type LookupResult = z.infer<typeof lookupResultSchema>;

export const lookupQuerySchema = z.union([
  z.object({ q: z.string().trim().min(2, "Type at least two characters").max(200) }),
  z.object({ barcode: z.string().regex(/^\d{8,14}$/, "That isn't a record's barcode") }),
]);

/** An album's pressings. The artist is the album's: Discogs doesn't repeat it here. */
export const albumPressingSchema = pressingSchema.omit({ artist: true });
export type AlbumPressing = z.infer<typeof albumPressingSchema>;
export const albumPressingsSchema = z.array(albumPressingSchema);

/** The Discogs token is only ever sent to the server, never back. */
export const discogsStatusSchema = z.object({ username: z.string().nullable() });
export type DiscogsStatus = z.infer<typeof discogsStatusSchema>;

export const discogsTokenSchema = z.object({
  token: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9]{20,100}$/, "That doesn't look like a Discogs token"),
});

/** A picture to load straight from Discogs, or null. */
export const liveCoverSchema = z.object({ url: z.string().nullable() });
