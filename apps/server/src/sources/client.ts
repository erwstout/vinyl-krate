import { setTimeout as sleep } from "node:timers/promises";
import { z } from "@vinylkrate/shared";
import { AppError } from "../errors.ts";
import { version } from "../version.ts";

/** Both sources ask apps to say who they are. */
export const USER_AGENT = `VinylKrate/${version} (+https://github.com/erwstout/vinyl-krate)`;

/** Less than the phone waits, so it hears what went wrong. */
const TIMEOUT_MS = 6_000;

/** A source refused, was too busy or didn't answer. */
export class SourceError extends AppError {
  /** The source's own HTTP status, if it answered. */
  readonly answered: number | null;

  constructor(message: string, answered: number | null = null) {
    super(message, 502);
    this.answered = answered;
  }
}

export interface SourceOptions {
  fetch?: typeof fetch;
  /** Gap between calls. Default: what the source allows. */
  minIntervalMs?: number;
  userAgent?: string;
}

interface ClientConfig extends SourceOptions {
  name: string;
  minIntervalMs: number;
  headers?: Record<string, string>;
  /** How often to try again when the source says it is too busy (503). */
  retries?: number;
}

/** Calls one source's JSON API, never faster than it allows. */
export class SourceClient {
  private nextCall = 0;
  private readonly config: ClientConfig;

  constructor(config: ClientConfig) {
    this.config = config;
  }

  /** The answer's JSON, or null for a 404. */
  async get(url: URL): Promise<unknown> {
    const { name, retries = 0 } = this.config;
    for (let attempt = 0; ; attempt++) {
      await this.turn();
      const res = await this.send(url);
      if (res.status === 404) return null;
      if (res.ok) {
        try {
          return await res.json();
        } catch {
          throw new SourceError(`${name}'s answer was cut off`);
        }
      }
      await res.body?.cancel();
      if (res.status === 503 && attempt < retries) continue;
      if (res.status === 429 || res.status === 503) throw new SourceError(`${name} is too busy right now. Try again in a minute.`, res.status);
      throw new SourceError(`${name} answered with an error (${res.status})`, res.status);
    }
  }

  /** Waits for this call's turn. */
  private async turn(): Promise<void> {
    const at = Math.max(Date.now(), this.nextCall);
    this.nextCall = at + this.config.minIntervalMs;
    if (at > Date.now()) await sleep(at - Date.now());
  }

  private async send(url: URL): Promise<Response> {
    const { name, headers, userAgent = USER_AGENT, fetch: fetchImpl = fetch } = this.config;
    try {
      return await fetchImpl(url, { headers: { "User-Agent": userAgent, Accept: "application/json", ...headers }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch {
      throw new SourceError(`${name} didn't answer`);
    }
  }
}

/*
 * Sources' answers are checked as they arrive. A field that doesn't fit is
 * left out and a bad item in a list is skipped, so one odd value never hides a
 * whole record.
 */
export const opt = <T extends z.ZodType>(schema: T) => schema.nullish().catch(undefined);
export const list = <T extends z.ZodType>(item: T) =>
  z
    .array(item.nullable().catch(null))
    .transform((items) => items.flatMap((x) => (x === null ? [] : [x as NonNullable<z.output<T>>])))
    .catch([]);

/** Text joined with commas, without repeats, or null when there is none. */
export const commaList = (parts: (string | null | undefined)[]): string | null =>
  [...new Set(parts.map((part) => part?.trim()).filter(Boolean))].join(", ") || null;

/** The year at the start of a date, or null. Sources write 0 for unknown. */
export const yearOf = (date: string | number | null | undefined): number | null => Number(/^\d{4}/.exec(String(date ?? ""))?.[0]) || null;
