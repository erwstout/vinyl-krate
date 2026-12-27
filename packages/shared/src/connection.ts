import { z } from "./zod.ts";

/** What the server knows about the call it just got: proof that the phone reached it, and as whom. */
export const connectionSchema = z.object({
  version: z.string(),
  user: z.object({
    /** Home Assistant's own ID for the person. */
    id: z.string(),
    name: z.string(),
  }),
});
export type Connection = z.infer<typeof connectionSchema>;

/** A small write, answered with the same text: shows that request bodies survive the way through Home Assistant. */
export const echoSchema = z.object({ text: z.string().max(200) });
export type Echo = z.infer<typeof echoSchema>;
