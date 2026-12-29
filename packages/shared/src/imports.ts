import { z } from "./zod.ts";

/** A record from Discogs that someone has to decide about before it is added. */
export const importChoiceSchema = z.object({
  /** Discogs' ID for this copy: two of the same pressing have two. */
  instanceId: z.number().int(),
  title: z.string(),
  artist: z.string(),
  /** A picture at Discogs. Not for keeping. */
  thumb: z.string().nullable(),
  /** For people: "Listed as CD". */
  reason: z.string(),
});
export type ImportChoice = z.infer<typeof importChoiceSchema>;

/** How far importing the owner's Discogs collection is. Nothing is added before they say so. */
export const discogsImportSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("reading"),
    read: z.number(),
    /** Null until Discogs has said how many there are. */
    total: z.number().nullable(),
  }),
  z.object({ status: z.literal("failed"), problem: z.string() }),
  z.object({
    status: z.literal("ready"),
    /** This reading's ID: what is added is what the person saw. */
    id: z.string(),
    /** All of the collection at Discogs. The next four add up to it. */
    total: z.number(),
    /** Can be added as they are. */
    ready: z.number(),
    /** In VinylKrate already. */
    here: z.number(),
    choices: z.array(importChoiceSchema),
    /** Discogs didn't send these in a way that can be read. */
    unreadable: z.number(),
    /** Pictures at Discogs of some that are ready. */
    thumbs: z.array(z.string()),
  }),
]);
export type DiscogsImport = z.infer<typeof discogsImportSchema>;

/** Adds what is ready in this reading, and of the choices only these. */
export const addImportSchema = z.object({ id: z.uuid(), chosen: z.array(z.number().int()).max(50_000) });

/** All that was added from this reading, also when the phone asks again after a lost answer. */
export const importedSchema = z.object({ added: z.number() });
export type AddImport = z.infer<typeof addImportSchema>;
export type Imported = z.infer<typeof importedSchema>;
