import { DrizzleQueryError } from "drizzle-orm";
import { type ApiErrorBody, errorMessage as messageOf } from "@vinylkrate/shared";

/** HTTP statuses a known error can answer with. */
type ErrorStatus = 400 | 401 | 403 | 404 | 409 | 429 | 500 | 502;

/**
 * An error the person should see: a broken rule, a missing record, a bad
 * value. The app's error handler answers with its status and body; any other error is
 * a bug or an outage, and answers a plain 500.
 */
export class AppError extends Error {
  readonly status: ErrorStatus;
  /** Extra response headers. */
  readonly headers: Record<string, string>;

  constructor(message: string, status: ErrorStatus, headers: Record<string, string> = {}) {
    super(message);
    this.status = status;
    this.headers = headers;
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
