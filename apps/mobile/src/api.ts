import type { ApiRoutes } from "@vinylkrate/server/api";
import { apiErrorBodySchema, type z } from "@vinylkrate/shared";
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

type Answer = { ok: boolean; status: number; json: () => Promise<unknown> };

/** What the server answers for an address it doesn't have. Every other 404 says what is missing. */
const UNKNOWN_ADDRESS = "Not found";

/** Waits for the answer and checks that it went well, or throws an error with the server's own message. */
export async function done(answer: Promise<Answer>): Promise<Answer> {
  const res = await answer;
  if (res.ok) return res;
  const { error } = apiErrorBodySchema.parse(await res.json().catch(() => null));
  if (res.status === 404 && error === UNKNOWN_ADDRESS) {
    throw new Error("VinylKrate in Home Assistant is too old for this app. Update it in Home Assistant under Settings, Apps.");
  }
  throw new Error(error ?? `VinylKrate answered with an error (${res.status})`);
}

/** The same, for an answer with JSON. It is checked: the server can be another version than the app. */
export async function read<T extends z.ZodType>(answer: Promise<Answer>, schema: T): Promise<z.output<T>> {
  const parsed = schema.safeParse(await (await done(answer)).json().catch(() => undefined));
  if (!parsed.success) throw new Error("The app and VinylKrate's server don't understand each other. Update both to the newest version.");
  return parsed.data;
}
