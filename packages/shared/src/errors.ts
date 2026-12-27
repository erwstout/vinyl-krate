import { z } from "./zod.ts";

/** A caught value's message: thrown values aren't always Errors. */
export const errorMessage = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/** The JSON body of an API error. Checked on the phone, since Home Assistant in between can answer an error with anything. */
export const apiErrorBodySchema = z.object({ error: z.string().optional().catch(undefined) }).catch({});
export type ApiErrorBody = z.infer<typeof apiErrorBodySchema>;
