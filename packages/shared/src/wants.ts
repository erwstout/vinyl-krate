import { MAX_PAID_CENTS, recordSchema, typed } from "./records.ts";
import { lookupSources, sourceIdSchemas } from "./sources.ts";
import { z } from "./zod.ts";

/** What someone can say about a record they are looking for. */
export const wantFieldsSchema = z.object({
  /** Any pressing of the album will do, not only the one it was found as. */
  anyPressing: z.boolean(),
  /** The most to pay, in hundredths. */
  maxCents: z.number().int().min(0).max(MAX_PAID_CENTS).nullable(),
  notes: typed(500),
});
export type WantFields = z.infer<typeof wantFieldsSchema>;

/** Puts a looked-up pressing on the wantlist. The rest can be filled in later. */
export const addWantSchema = z.discriminatedUnion("source", [
  z.object({ source: z.literal("discogs"), sourceId: sourceIdSchemas.discogs }),
  z.object({ source: z.literal("musicbrainz"), sourceId: sourceIdSchemas.musicbrainz }),
]);
export type AddWant = z.infer<typeof addWantSchema>;

/** A record on the wantlist. */
export const wantSchema = recordSchema.omit({ copies: true, detailsPending: true }).extend({
  source: z.enum(lookupSources),
  sourceId: z.string(),
  ...wantFieldsSchema.shape,
  /** ISO time. */
  addedAt: z.string(),
});
export type Want = z.infer<typeof wantSchema>;
export const wantsSchema = z.array(wantSchema);
