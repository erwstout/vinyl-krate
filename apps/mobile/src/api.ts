import type { ApiRoutes } from "@vinylkrate/server/api";
import { type ApiErrorBody, apiErrorBodySchema, type z } from "@vinylkrate/shared";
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

type Answer<Body = unknown> = { ok: boolean; status: number; json: () => Promise<Body> };

/** What released servers answer for an address they don't have. Written out here, because their text can't change any more. */
const UNKNOWN_ADDRESS = "Not found";

/** Waits for the answer and checks that it went well, or throws an error with the server's own message. */
export async function done(answer: Promise<Answer>): Promise<Answer> {
  const res = await answer;
  if (res.ok) return res;
  const { error } = apiErrorBodySchema.parse(await res.json().catch(() => null));
  if (res.status === 404 && error === UNKNOWN_ADDRESS) {
    throw new Error("VinylKrate in Home Assistant can't do this yet. Update it there under Settings, Apps. Already up to date? Then update this app.");
  }
  throw new Error(error ?? `VinylKrate answered with an error (${res.status})`);
}

/** The same, for an answer with JSON. It is checked: the server can be another version than the app. The types only catch a schema for another address. */
export async function read<T extends z.ZodType>(answer: Promise<Answer<z.input<T> | ApiErrorBody>>, schema: T): Promise<z.output<T>> {
  const parsed = schema.safeParse(await (await done(answer)).json().catch(() => undefined));
  if (!parsed.success) throw new Error("The app and VinylKrate's server don't understand each other. Update both to the newest version.");
  return parsed.data;
}
