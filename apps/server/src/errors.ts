import { DrizzleQueryError } from "drizzle-orm";
import { type ApiErrorBody, errorMessage as messageOf } from "@vinylkrate/shared";

/** HTTP statuses a known error can answer with. */
type ErrorStatus = 400 | 404 | 409 | 502;

/**
 * An error the person should see: a broken rule, a missing record, a bad
 * value. The app's error handler answers with its status and body; any other error is
 * a bug or an outage, and answers a plain 500.
 */
export class AppError extends Error {
  readonly status: ErrorStatus;

  constructor(message: string, status: ErrorStatus, options?: ErrorOptions) {
    super(message, options);
    this.status = status;
  }

  /** The JSON answer. */
  body(): ApiErrorBody {
    return { error: this.message };
  }
}

/**
 * The error to log or show. Drizzle puts the query's values in its message,
 * and those can be an API token or notes: use SQLite's own
 * error underneath ("database or disk is full") instead.
 */
export const withoutQueryValues = (err: unknown): unknown => (err instanceof DrizzleQueryError ? (err.cause ?? new Error("Database query failed")) : err);

/** A caught value's message, safe to log, store or show. Use this one on the server, not `@vinylkrate/shared`'s. */
export const errorMessage = (err: unknown): string => messageOf(withoutQueryValues(err));

/** Node leaves the message empty when it tried several addresses of a host: what went wrong with each is inside. */
const causeMessage = (cause: unknown): string =>
  cause instanceof AggregateError && !cause.message ? [...new Set(cause.errors.map(errorMessage))].join(", ") : errorMessage(cause);

/**
 * A caught value's message with what is underneath it, for the log only:
 * "Discogs didn't answer (fetch failed: getaddrinfo ENOTFOUND api.discogs.com)".
 */
export function errorReason(err: unknown): string {
  const causes: string[] = [];
  // A few levels are plenty, and a cause can point back at itself.
  for (let cause = err instanceof AppError ? err.cause : undefined; cause !== undefined && causes.length < 3; ) {
    causes.push(causeMessage(cause));
    cause = cause instanceof Error ? cause.cause : undefined;
  }
  return causes.length > 0 ? `${errorMessage(err)} (${causes.join(": ")})` : errorMessage(err);
}
