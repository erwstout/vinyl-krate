import type { z } from "@vinylkrate/shared";

/** What the connection code needs from the phone. Tests pass Node's versions. */
export interface Platform {
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  WebSocket: new (url: string) => WebSocket;
  /** The phone's encrypted storage. */
  storage: {
    get: (key: string) => Promise<string | null>;
    set: (key: string, value: string) => Promise<void>;
    remove: (key: string) => Promise<void>;
  };
  randomBytes: (count: number) => Uint8Array;
  /** SHA-256 of the text, in base64. */
  sha256: (text: string) => Promise<string>;
  /** How long to wait for an answer. Only tests change it. */
  timeoutMs?: number;
}

/** Why VinylKrate can't be reached, as far as the app can tell. The message says it in words. */
export type ConnectionProblem =
  /** What was typed isn't a usable address. */
  | "address"
  /** No answer: no signal, or Home Assistant isn't reachable from here. */
  | "unreachable"
  /** Home Assistant doesn't accept the login (any more). */
  | "login"
  /** Home Assistant is too old. */
  | "outdated"
  /** The VinylKrate app isn't installed in Home Assistant, or this person may not open it. */
  | "not-found"
  /** It is installed but not running. */
  | "stopped"
  /** Anything else. */
  | "unexpected";

export class ConnectionError extends Error {
  readonly problem: ConnectionProblem;

  constructor(problem: ConnectionProblem, message: string) {
    super(message);
    this.name = "ConnectionError";
    this.problem = problem;
  }
}

/** How long to wait for Home Assistant, unless the platform says otherwise. */
export const TIMEOUT_MS = 15_000;

/** fetch that gives up after a while, says so in words, and leaves the phone's own cookies out. `init.signal` ends it earlier. For text, not files. */
export async function send(platform: Platform, url: string, init: RequestInit = {}): Promise<Response> {
  const abort = new AbortController();
  // By hand: Hermes may not have AbortSignal.any.
  const cancel = () => abort.abort();
  if (init.signal?.aborted) cancel();
  init.signal?.addEventListener("abort", cancel);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error("Timeout"));
      abort.abort();
    }, platform.timeoutMs ?? TIMEOUT_MS);
  });
  // Reads the body here too: the signal can drop halfway, and nothing else would end the wait.
  const answer = async () => {
    // "omit": Android's cookie store would otherwise replace the Cookie header set here.
    const res = await platform.fetch(url, { ...init, credentials: "omit", signal: abort.signal });
    const body = await res.text();
    return new Response(body || null, { status: res.status, headers: res.headers });
  };
  try {
    return await Promise.race([answer(), timeout]);
  } catch {
    throw new ConnectionError("unreachable", "Home Assistant didn't answer. Check your connection and the address.");
  } finally {
    clearTimeout(timer);
    init.signal?.removeEventListener("abort", cancel);
  }
}

/** The text's JSON, or undefined when it isn't any. */
export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Reads what Home Assistant sent, or says that this app doesn't know it. */
export function understood<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new ConnectionError("unexpected", "Home Assistant answered in a way VinylKrate doesn't know. Update both to the newest version.");
  return parsed.data;
}
