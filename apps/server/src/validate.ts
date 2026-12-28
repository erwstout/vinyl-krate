import { validator } from "hono/validator";
import type { ApiErrorBody, z } from "@vinylkrate/shared";

/** Validates a JSON body with a Zod schema. Bad input gets a 400, with the schema's own message if it has one. */
export const jsonBody = <T extends z.ZodType>(schema: T) => validated("json", schema);

/** Validates the query string with a Zod schema (use z.coerce for numbers). */
export const queryParams = <T extends z.ZodType>(schema: T) => validated("query", schema);

/** Validates the path's parameters with a Zod schema (use z.coerce for numbers). */
export const pathParams = <T extends z.ZodType>(schema: T) => validated("param", schema);

const validated = <T extends z.ZodType, K extends "json" | "query" | "param">(target: K, schema: T) =>
  validator(target, (value, c) => {
    const result = schema.safeParse(value);
    if (!result.success) {
      return c.json({ error: writtenMessage(schema, value) ?? "Invalid request" } satisfies ApiErrorBody, 400);
    }
    return result.data as z.output<T>;
  });

/**
 * The first message a schema has for this value ("Give the record a title"),
 * or undefined when Zod only has its own ("Invalid input: expected string").
 * A schema's messages win over the blank one given here.
 */
const writtenMessage = (schema: z.ZodType, value: unknown): string | undefined =>
  schema.safeParse(value, { error: () => "" }).error?.issues.find((i) => i.message)?.message;
