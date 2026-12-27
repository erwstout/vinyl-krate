import type { ApiRoutes } from "@vinylkrate/server/api";
import { apiErrorBodySchema } from "@vinylkrate/shared";
import { hc } from "hono/client";
import type { HomeAssistant } from "./homeAssistant/HomeAssistant.ts";

/** Stands in for the server's address, which is only known once Home Assistant has given it. */
const PLACEHOLDER = "http://vinylkrate.invalid";

/** The typed client for VinylKrate's API. */
export const createApi = (home: HomeAssistant) =>
  hc<ApiRoutes>(`${PLACEHOLDER}/api`, {
    fetch: (url: RequestInfo | URL, init?: RequestInit) => home.fetch(String(url).slice(PLACEHOLDER.length), init),
  });

export type Api = ReturnType<typeof createApi>;

/** The answer's JSON, or an error with the server's own message. */
export async function json(res: { ok: boolean; status: number; json: () => Promise<unknown> }): Promise<unknown> {
  if (res.ok) return res.json();
  const { error } = apiErrorBodySchema.parse(await res.json().catch(() => null));
  throw new Error(error ?? `VinylKrate answered with an error (${res.status})`);
}
