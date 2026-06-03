import type { DiscogsSearchResult, Release, User } from "../types";

/**
 * Base path the app is served under. Injected at request time by the backend
 * (`window.__BASE_PATH__`) so the same build works at the domain root or behind
 * a Home Assistant ingress prefix. Normalized to have no trailing slash.
 */
function basePath(): string {
  const raw = (window as { __BASE_PATH__?: string }).__BASE_PATH__ ?? "";
  return raw.replace(/\/$/, "");
}

/** Build an API URL honoring the ingress base path. */
export function apiUrl(path: string): string {
  return `${basePath()}/api${path}`;
}

/** Build a proxied cover-art URL for a Discogs image. */
export function imageUrl(discogsUrl: string | null | undefined): string | null {
  if (!discogsUrl) return null;
  return `${basePath()}/api/images?url=${encodeURIComponent(discogsUrl)}`;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(apiUrl(path), {
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  if (!res.ok) {
    let message = res.statusText;
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      /* non-JSON error */
    }
    throw new ApiError(message, res.status);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const api = {
  // auth
  me: () => request<{ user: User }>("/auth/me"),
  login: (username: string, password: string) =>
    request<{ user: User }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),
  logout: () => request<{ ok: true }>("/auth/logout", { method: "POST" }),

  // library
  listLibrary: (search: string, sort: string) =>
    request<{ releases: Release[] }>(
      `/library?search=${encodeURIComponent(search)}&sort=${sort}`,
    ),
  getRelease: (id: number) => request<{ release: Release }>(`/library/${id}`),
  addByDiscogsId: (discogsReleaseId: number, barcode?: string) =>
    request<{ release: Release }>("/library", {
      method: "POST",
      body: JSON.stringify({ discogsReleaseId, barcode }),
    }),
  updateRelease: (id: number, patch: { notes?: string; rating?: number }) =>
    request<{ release: Release }>(`/library/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
  deleteRelease: (id: number) =>
    request<{ ok: true }>(`/library/${id}`, { method: "DELETE" }),

  // discogs lookups
  lookupBarcode: (code: string) =>
    request<{ results: DiscogsSearchResult[] }>(
      `/discogs/barcode/${encodeURIComponent(code)}`,
    ),
  searchDiscogs: (q: string) =>
    request<{ results: DiscogsSearchResult[] }>(
      `/discogs/search?q=${encodeURIComponent(q)}`,
    ),
};
