import { z } from "./zod.ts";

/** Where records are looked up. */
export const lookupSources = ["discogs", "musicbrainz"] as const;
export type LookupSource = (typeof lookupSources)[number];
export const lookupSourceNames: Record<LookupSource, string> = { discogs: "Discogs", musicbrainz: "MusicBrainz" };

/** Where a record's details came from. "manual": typed in. */
export const sources = [...lookupSources, "manual"] as const;
export type Source = (typeof sources)[number];

/** What each source's IDs look like. They end up in addresses, so nothing else gets through. */
export const sourceIdSchemas = {
  discogs: z.string().regex(/^\d{1,12}$/),
  musicbrainz: z.guid(),
} satisfies Record<LookupSource, z.ZodType>;

/** Which pressing, for one that a lookup found. */
export const foundPressingSchema = z.discriminatedUnion("source", [
  z.object({ source: z.literal("discogs"), sourceId: sourceIdSchemas.discogs }),
  z.object({ source: z.literal("musicbrainz"), sourceId: sourceIdSchemas.musicbrainz }),
]);
export type FoundPressing = z.infer<typeof foundPressingSchema>;

/** What is known about a pressing, whether it was just found or is in the collection. */
export const pressingFactsSchema = z.object({
  /** The source's ID for the album, shared by all its pressings. */
  albumId: z.string().nullable(),
  title: z.string(),
  artist: z.string(),
  label: z.string().nullable(),
  catalogNumber: z.string().nullable(),
  year: z.number().nullable(),
  country: z.string().nullable(),
  /** "LP, Reissue, Pink". */
  format: z.string().nullable(),
  barcodes: z.array(z.string()),
});
