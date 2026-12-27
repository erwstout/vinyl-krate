import { pino } from "pino";
import { DrizzleQueryError } from "drizzle-orm";
import { withoutQueryValues } from "./errors.ts";

/**
 * Server log (pino, JSON lines). Level from VINYLKRATE_LOG_LEVEL: trace, debug,
 * info (default), warn, error, fatal or silent. `pnpm dev` runs at debug
 * through pino-pretty: every API request. Logs stay
 * on this machine; never log tokens, cookies or query strings.
 */
export function parseLogLevel(value: string | undefined): pino.LevelWithSilent {
  const v = value?.trim().toLowerCase() ?? "";
  return v === "silent" || Object.hasOwn(pino.levels.values, v) ? (v as pino.LevelWithSilent) : "info";
}

export const logOptions = {
  level: parseLogLevel(process.env.VINYLKRATE_LOG_LEVEL),
  // No pid/hostname on every line: the container already knows.
  base: null,
  timestamp: pino.stdTimeFunctions.isoTime,
  // A failed query's error lists its values, which can be tokens or notes.
  // Its SQL has only placeholders, so that stays: it says which query failed.
  serializers: {
    err: (err: unknown) => ({
      ...pino.stdSerializers.err(withoutQueryValues(err) as Error),
      ...(err instanceof DrizzleQueryError && { query: err.query }),
    }),
  },
} satisfies pino.LoggerOptions;

export const log = pino(logOptions);
