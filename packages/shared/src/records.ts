import { foundPressingSchema, pressingFactsSchema, sources } from "./sources.ts";
import { z } from "./zod.ts";

/** The grades record stores use, best first. */
export const conditions = ["M", "NM", "VG+", "VG", "G", "P"] as const;
export type Condition = (typeof conditions)[number];

export const conditionNames: Record<Condition, string> = {
  M: "Mint",
  NM: "Near mint",
  "VG+": "Very good plus",
  VG: "Very good",
  G: "Good",
  P: "Poor",
};

/** Text someone typed: trimmed, and null when nothing is left. */
export const typedText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((text) => text || null)
    .nullable();

/** A million, in hundredths. */
export const MAX_PAID_CENTS = 100_000_000;

/** Characters. */
export const MAX_CRATE = 100;
export const MAX_NOTES = 5000;
export const MAX_BOUGHT_AT = 200;
/** Of a record typed in by hand. An artist's name can be as long as a title. */
export const MAX_TITLE = 300;
export const MAX_LABEL = 200;
export const MAX_CATALOG_NUMBER = 100;

/** What someone can say about a copy they own. */
export const copyFieldsSchema = z.object({
  recordCondition: z.enum(conditions).nullable(),
  sleeveCondition: z.enum(conditions).nullable(),
  /** In hundredths. VinylKrate doesn't know the currency. */
  paidCents: z.number().int().min(0).max(MAX_PAID_CENTS).nullable(),
  /** YYYY-MM-DD. */
  boughtOn: z.iso.date().nullable(),
  /** The store. */
  boughtAt: typedText(MAX_BOUGHT_AT),
  /** Where it is kept. */
  crate: typedText(MAX_CRATE),
  notes: typedText(MAX_NOTES),
});
export type CopyFields = z.infer<typeof copyFieldsSchema>;

export const emptyCopy: CopyFields = {
  recordCondition: null,
  sleeveCondition: null,
  paidCents: null,
  boughtOn: null,
  boughtAt: null,
  crate: null,
  notes: null,
};

/** The phone makes the ID, so sending a copy again after a lost answer doesn't add it twice. */
export const newCopySchema = copyFieldsSchema.extend({ id: z.uuid() });
export type NewCopy = z.infer<typeof newCopySchema>;

export const copySchema = copyFieldsSchema.extend({
  id: z.string(),
  /** ISO time. */
  addedAt: z.string(),
});
export type Copy = z.infer<typeof copySchema>;

/** Copies to delete together, by ID. */
export const deleteCopiesSchema = z.object({ ids: z.array(z.uuid()).min(1) });

/** A record in the collection: one pressing, with the copies of it. */
export const recordSchema = pressingFactsSchema.extend({
  id: z.number(),
  source: z.enum(sources),
  sourceId: z.string().nullable(),
  genres: z.array(z.string()),
  /** Paths on VinylKrate's server: 1200 and 500 pixels wide. */
  cover: z.string().nullable(),
  thumb: z.string().nullable(),
  /** A dark color from the cover, for the record's page. */
  color: z.string().nullable(),
  /** The server is looking for a cover right now, so asking again soon is worth it. */
  coverPending: z.boolean(),
  /** When the album first came out, which is earlier than `year` for a repressing. Null: not known (yet). Servers before 0.3 don't say. */
  originalYear: z.number().nullable().default(null),
  /** Imported, and its tracks and other details are still to come. Servers before 0.3 don't say. */
  detailsPending: z.boolean().default(false),
  /** Oldest first. */
  copies: z.array(copySchema),
});
export type CollectionRecord = z.infer<typeof recordSchema>;
export const recordsSchema = z.array(recordSchema);

export const trackSchema = z.object({
  /** "A1", or empty for a heading. */
  position: z.string(),
  title: z.string(),
  /** "4:12", or empty. */
  duration: z.string(),
});
export type Track = z.infer<typeof trackSchema>;

/** More about the pressing, such as its matrix number or producer. */
export const detailSchema = z.object({ label: z.string(), value: z.string() });
export type Detail = z.infer<typeof detailSchema>;

export const recordPageSchema = recordSchema.extend({
  tracks: z.array(trackSchema),
  details: z.array(detailSchema),
  /** The pressing's page at the source. */
  sourceUrl: z.string().nullable(),
});
export type RecordPage = z.infer<typeof recordPageSchema>;

/** A record typed in by hand. */
export const manualRecordSchema = z.object({
  title: z.string().trim().min(1, "Give the record a title").max(MAX_TITLE),
  artist: z.string().trim().min(1, "Who is it by?").max(MAX_TITLE),
  label: typedText(MAX_LABEL),
  catalogNumber: typedText(MAX_CATALOG_NUMBER),
  year: z
    .number({ error: "Four digits, such as 1974" })
    .int("Four digits, such as 1974")
    .min(1877, "That is before the first record")
    .max(2200, "That is too far ahead")
    .nullable(),
});

/** Adds a copy of a looked-up pressing or a hand-typed record. */
export const addRecordSchema = z.object({
  release: z.discriminatedUnion("source", [...foundPressingSchema.options, manualRecordSchema.extend({ source: z.literal("manual") })]),
  copy: newCopySchema,
});
export type AddRecord = z.infer<typeof addRecordSchema>;
