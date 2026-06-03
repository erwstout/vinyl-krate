import { env } from "../env.js";

const BASE = "https://api.discogs.com";

export class DiscogsError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "DiscogsError";
  }
}

/**
 * Discogs rate-limits on a 60s moving average and *requires* a unique
 * User-Agent. We serialize requests behind a small minimum spacing so a burst
 * of lookups (e.g. scanning several records in a row) never trips a 429.
 */
let chain: Promise<unknown> = Promise.resolve();
const MIN_SPACING_MS = 1100;
let lastRequestAt = 0;

async function spacedFetch(path: string): Promise<Response> {
  const run = async (): Promise<Response> => {
    const wait = Math.max(0, lastRequestAt + MIN_SPACING_MS - Date.now());
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastRequestAt = Date.now();

    const headers: Record<string, string> = {
      "User-Agent": env.discogs.userAgent,
      Accept: "application/json",
    };
    if (env.discogs.token) {
      headers.Authorization = `Discogs token=${env.discogs.token}`;
    }
    return fetch(`${BASE}${path}`, { headers });
  };

  // Serialize while preserving each caller's own result/error.
  const result = chain.then(run, run);
  chain = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

async function getJson<T>(path: string): Promise<T> {
  if (!env.discogs.token) {
    throw new DiscogsError(
      "Discogs token is not configured. Set DISCOGS_TOKEN to enable lookups.",
      503,
    );
  }
  const res = await spacedFetch(path);
  if (res.status === 429) {
    throw new DiscogsError("Discogs rate limit hit — try again shortly.", 429);
  }
  if (!res.ok) {
    throw new DiscogsError(`Discogs request failed (${res.status})`, res.status);
  }
  return (await res.json()) as T;
}

export interface DiscogsSearchResult {
  id: number;
  type: string;
  title: string;
  year?: string;
  country?: string;
  label?: string[];
  genre?: string[];
  style?: string[];
  format?: string[];
  catno?: string;
  barcode?: string[];
  thumb?: string;
  cover_image?: string;
}

interface DiscogsSearchResponse {
  results: DiscogsSearchResult[];
  pagination: { items: number; pages: number; page: number };
}

export async function searchByBarcode(
  barcode: string,
): Promise<DiscogsSearchResult[]> {
  // Discogs matches barcodes numerically; strip everything but digits.
  const digits = barcode.replace(/\D/g, "");
  const data = await getJson<DiscogsSearchResponse>(
    `/database/search?type=release&barcode=${encodeURIComponent(digits)}`,
  );
  return data.results;
}

export async function searchByQuery(
  q: string,
): Promise<DiscogsSearchResult[]> {
  const data = await getJson<DiscogsSearchResponse>(
    `/database/search?type=release&q=${encodeURIComponent(q)}`,
  );
  return data.results;
}

export interface DiscogsRelease {
  id: number;
  title: string;
  year?: number;
  country?: string;
  notes?: string;
  artists?: { name: string }[];
  labels?: { name: string; catno?: string }[];
  genres?: string[];
  styles?: string[];
  formats?: { name: string; descriptions?: string[] }[];
  identifiers?: { type: string; value: string }[];
  images?: { type: string; uri: string; uri150?: string }[];
  tracklist?: { position: string; title: string; duration?: string }[];
}

export async function getRelease(id: number): Promise<DiscogsRelease> {
  return getJson<DiscogsRelease>(`/releases/${id}`);
}
