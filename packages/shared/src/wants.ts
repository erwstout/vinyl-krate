import { MAX_PAID_CENTS, recordSchema, typedText } from "./records.ts";
import { foundPressingSchema, lookupSources } from "./sources.ts";
import { z } from "./zod.ts";

/** Characters. */
export const MAX_WANT_NOTES = 500;

/** What someone can say about a record they are looking for. */
export const wantFieldsSchema = z.object({
  /** Any pressing of the album will do, not only the one it was found as. */
  anyPressing: z.boolean(),
  /** The most to pay, in hundredths. */
  maxCents: z.number().int().min(0).max(MAX_PAID_CENTS).nullable(),
  notes: typedText(MAX_WANT_NOTES),
});
export type WantFields = z.infer<typeof wantFieldsSchema>;

/** Changes what someone is looking for. With `pressing` it becomes another pressing, and gets that one's ID. */
export const changeWantSchema = wantFieldsSchema.extend({ pressing: foundPressingSchema.optional() });
export type ChangeWant = z.infer<typeof changeWantSchema>;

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
