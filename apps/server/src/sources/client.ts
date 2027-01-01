import { z } from "@vinylkrate/shared";
import { AppError } from "../errors.ts";
import { version } from "../version.ts";
import { readBytes, TooLargeError } from "./readBytes.ts";

/** Both sources ask apps to say who they are. */
export const USER_AGENT = `VinylKrate/${version} (+https://github.com/erwstout/vinyl-krate)`;

/** For one call. What the phone waits for can take several, so its lookups also have a deadline (lookups.ts). */
const TIMEOUT_MS = 6_000;
/** For one without a signal, which nobody is waiting for. */
const BACKGROUND_TIMEOUT_MS = 30_000;
/** Told to wait longer than this, it is better to try again another time. */
const MAX_WAIT_MS = 5 * 60_000;
/** The largest real answers are a few hundred kilobytes. */
const MAX_ANSWER_BYTES = 8 * 1024 * 1024;

/** A source refused, was too busy or didn't answer. */
export class SourceError extends AppError {
  /** The source's own HTTP status, if it answered. */
  readonly answered: number | null;

  /** `cause`: what went wrong underneath, for the log. */
  constructor(message: string, answered: number | null = null, cause?: unknown) {
    super(message, 502, { cause });
    this.answered = answered;
  }

  /** The source is busy, down or out of reach: asking again later can help. */
  get temporary(): boolean {
    return this.answered === null || this.answered === 429 || this.answered >= 500;
  }

  /** It answered well, but with something VinylKrate can't use. Asking again gives the same. */
  get unreadable(): boolean {
    return this.answered === 200;
  }
}

/** Only part of a search worked. What it did find is worth showing, with why there may be more. */
export class PartialAnswer<Item> extends SourceError {
  readonly found: Item[];

  constructor(found: Item[], why: SourceError) {
    super(why.message, why.answered, why.cause);
    this.found = found;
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
  /** Waits as long as a 429 says. Holds up every call, so only for a source nobody waits for. */
  waitWhenTold?: boolean;
}

/**
 * Calls one source's JSON API, never faster than it allows. Calls with a
 * signal are for someone who is waiting: they go before those without one, and
 * leave the queue when the signal ends.
 */
export class SourceClient {
  private readonly config: ClientConfig;
  private readonly waiting: { urgent: (() => void)[]; background: (() => void)[] } = { urgent: [], background: [] };
  /** In performance.now() time, which doesn't jump when the clock is set. */
  private nextCall = 0;
  private timer: NodeJS.Timeout | null = null;

  constructor(config: ClientConfig) {
    this.config = config;
  }

  /** The answer, checked with the schema, or null for a 404. */
  async get<T extends z.ZodType>(url: URL, schema: T, signal?: AbortSignal): Promise<z.output<T> | null> {
    const { name, retries = 0, waitWhenTold = false } = this.config;
    for (let attempt = 0; ; attempt++) {
      await this.turn(signal);
      const res = await this.send(url, signal);
      if (res.ok) return this.read(res, schema);
      await res.body?.cancel();
      if (res.status === 404) return null;
      if (res.status === 503 && attempt < retries) continue;
      const wait = Number(res.headers.get("Retry-After")) * 1000;
      if (res.status === 429 && attempt < retries && waitWhenTold && wait > 0 && wait <= MAX_WAIT_MS) {
        this.nextCall = Math.max(this.nextCall, performance.now() + wait);
        continue;
      }
      if (res.status === 429 || res.status === 503) throw this.tooBusy(res.status);
      throw new SourceError(`${name} answered with an error (${res.status})`, res.status);
    }
  }

  private tooBusy(answered?: number): SourceError {
    return new SourceError(`${this.config.name} is too busy right now. Try again in a minute.`, answered);
  }

  private async read<T extends z.ZodType>(res: Response, schema: T): Promise<z.output<T>> {
    const { name } = this.config;
    let json: unknown;
    try {
      json = JSON.parse(new TextDecoder().decode(await readBytes(res, MAX_ANSWER_BYTES)));
    } catch (err) {
      throw err instanceof TooLargeError
        ? new SourceError(`${name}'s answer was too large`, res.status)
        : new SourceError(`${name}'s answer was cut off`, null, err);
    }
    const parsed = schema.safeParse(json);
    if (!parsed.success) throw new SourceError(`${name} sent something VinylKrate can't read`, res.status);
    return parsed.data;
  }

  /** Waits for this call's turn. */
  private turn(signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) return Promise.reject(this.tooBusy());
    const { promise, resolve, reject } = Promise.withResolvers<void>();
    const queue = signal ? this.waiting.urgent : this.waiting.background;
    const leave = () => {
      queue.splice(queue.indexOf(go), 1);
      reject(this.tooBusy());
    };
    const go = () => {
      signal?.removeEventListener("abort", leave);
      resolve();
    };
    signal?.addEventListener("abort", leave, { once: true });
    queue.push(go);
    this.letNextGo();
    return promise;
  }

  private letNextGo(): void {
    if (this.timer) return;
    const wait = this.nextCall - performance.now();
    if (wait <= 0) {
      const go = this.waiting.urgent.shift() ?? this.waiting.background.shift();
      if (!go) return;
      this.nextCall = performance.now() + this.config.minIntervalMs;
      go();
    }
    if (this.waiting.urgent.length + this.waiting.background.length === 0) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.letNextGo();
    }, this.nextCall - performance.now());
  }

  private async send(url: URL, signal?: AbortSignal): Promise<Response> {
    const { name, headers, userAgent = USER_AGENT, fetch: fetchImpl = fetch } = this.config;
    const timeout = AbortSignal.timeout(signal ? TIMEOUT_MS : BACKGROUND_TIMEOUT_MS);
    try {
      return await fetchImpl(url, {
        headers: { "User-Agent": userAgent, Accept: "application/json", ...headers },
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
    } catch (err) {
      throw new SourceError(`${name} didn't answer`, null, err);
    }
  }
}

/*
 * Sources' answers are checked as they arrive. A field that doesn't fit is
 * left out and a bad item in a list is skipped, so one odd value never hides a
 * whole record.
 */
export const opt = <T extends z.ZodType>(schema: T) => schema.nullish().catch(undefined);
/** A list that has to be there: without it this isn't the answer that was asked for. */
export const items = <T extends z.ZodType>(item: T) =>
  z.array(item.nullable().catch(null)).transform((all) => all.flatMap((x) => (x === null ? [] : [x as NonNullable<z.output<T>>])));
/** A list inside an item. Empty when it is missing. */
export const list = <T extends z.ZodType>(item: T) => items(item).catch([]);

/** Text joined with commas, without repeats, or null when there is none. */
export const commaList = (parts: (string | null | undefined)[]): string | null =>
  [...new Set(parts.map((part) => part?.trim()).filter(Boolean))].join(", ") || null;

/** The year at the start of a date, or null. Sources write 0 for unknown. */
export const yearOf = (date: string | number | null | undefined): number | null => Number(/^\d{4}/.exec(String(date ?? ""))?.[0]) || null;
