import { randomUUID } from "node:crypto";
import { type CollectionRecord, type DiscogsImport, emptyCopy, type FoundPressing, type Want, type WantFields } from "@vinylkrate/shared";
import { describe, expect, it, vi } from "vitest";
import { discogsRelease, musicBrainzRelease } from "./fixtures.ts";
import { fakeFetch, testApp } from "./helpers.ts";

const TOKEN = "abcdefghijklmnopqrstuvwxyz";
const ferry: FoundPressing = { source: "discogs", sourceId: "900" };
/** Another pressing of the same album. */
const reissue: FoundPressing = { source: "discogs", sourceId: "901" };
const glasshouse: FoundPressing = { source: "musicbrainz", sourceId: musicBrainzRelease.id };
const anyPressing: WantFields = { anyPressing: true, maxCents: null, notes: null };

async function wantlist() {
  const onRecordAdded = vi.fn();
  const { fetch, calls } = fakeFetch({
    "/oauth/identity": { username: "erin" },
    "/releases/900": discogsRelease,
    "/releases/901": { ...discogsRelease, id: 901, year: 2014 },
    [`/release/${musicBrainzRelease.id}`]: musicBrainzRelease,
    "/collection/fields": { fields: [] },
    "/collection/folders/0/releases": {
      pagination: { pages: 1, items: 1 },
      releases: [
        {
          instance_id: 5,
          id: 900,
          folder_id: 1,
          rating: 0,
          date_added: "2020-01-01T00:00:00-08:00",
          basic_information: { ...discogsRelease, formats: [{ name: "Vinyl", qty: "1", descriptions: ["LP"] }], thumb: "" },
        },
      ],
    },
    "/collection/folders": { folders: [] },
  });
  const app = await testApp({ homeAssistant: false, fetch, onRecordAdded });
  const send = (method: string, path: string, body?: unknown) =>
    app.request(`/api${path}`, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const get = async <T>(path: string) => (await (await send("GET", path)).json()) as T;
  const idFrom = async (answer: Promise<Response> | Response) => ((await (await answer).json()) as { id: number }).id;
  await send("PUT", "/settings/discogs", { token: TOKEN });
  return {
    send,
    get,
    calls,
    onRecordAdded,
    want: (release: FoundPressing) => idFrom(send("POST", "/wants", release)),
    own: (release: FoundPressing, id: string = randomUUID()) => idFrom(send("POST", "/records", { release, copy: { ...emptyCopy, id } })),
    wants: () => get<Want[]>("/wants"),
    records: () => get<CollectionRecord[]>("/records"),
  };
}

describe("the wantlist", () => {
  it("keeps a looked-up pressing without adding it to the collection", async () => {
    const { send, want, wants, records, onRecordAdded } = await wantlist();
    const id = await want(ferry);
    expect(onRecordAdded).toHaveBeenCalledOnce();
    expect(await wants()).toEqual([
      expect.objectContaining({ id, title: "Night Ferry", genres: ["Folk"], albumId: "70", coverPending: true, thumb: null, ...anyPressing }),
    ]);
    expect(await records()).toEqual([]);
    expect((await send("GET", `/records/${id}`)).status).toBe(404);
  });

  it("wants a record once, however often the phone sends it, and keeps what was filled in", async () => {
    const { send, want, wants } = await wantlist();
    const id = await want(ferry);
    expect((await send("PUT", `/wants/${id}`, { anyPressing: false, maxCents: 3000, notes: " First pressing only " })).status).toBe(204);
    expect(await want(ferry)).toBe(id);
    expect(await wants()).toEqual([expect.objectContaining({ id, anyPressing: false, maxCents: 3000, notes: "First pressing only" })]);
  });

  it("lists the newest first, and forgets what is deleted", async () => {
    const { send, want, wants, calls } = await wantlist();
    const id = await want(ferry);
    await want(glasshouse);
    expect((await wants()).map(({ title }) => title)).toEqual(["Glasshouse", "Night Ferry"]);
    for (let i = 0; i < 2; i++) expect((await send("DELETE", `/wants/${id}`)).status).toBe(204);
    expect((await wants()).map(({ title }) => title)).toEqual(["Glasshouse"]);
    expect((await send("PUT", `/wants/${id}`, anyPressing)).status).toBe(404);
    // Its details went with it.
    await want(ferry);
    expect(calls.filter(({ url }) => url.pathname === "/releases/900")).toHaveLength(2);
  });

  it("can become another pressing, which can be wanted already", async () => {
    const { send, want, wants } = await wantlist();
    const id = await want(ferry);
    const [{ addedAt } = { addedAt: "" }] = await wants();
    const fields: WantFields = { anyPressing: false, maxCents: 2000, notes: "Mint" };
    expect((await send("PUT", `/wants/${id}`, { ...fields, pressing: reissue })).status).toBe(204);
    const [moved, ...none] = await wants();
    expect(none).toEqual([]);
    expect(moved).toMatchObject({ ...fields, sourceId: "901", year: 2014, addedAt });

    const other = await want(ferry);
    expect((await send("PUT", `/wants/${other}`, { ...anyPressing, pressing: reissue })).status).toBe(204);
    expect(await wants()).toEqual([expect.objectContaining({ id: moved?.id, ...anyPressing })]);
    expect((await send("PUT", `/wants/${other}`, { ...anyPressing, pressing: ferry })).status).toBe(404);
    expect((await send("PUT", `/wants/${moved?.id}`, { ...anyPressing, pressing: { source: "discogs", sourceId: "404" } })).status).toBe(404);
    expect(await wants()).toHaveLength(1);
  });

  it("refuses what makes no sense", async () => {
    const { send, want, wants } = await wantlist();
    const id = await want(ferry);
    expect((await send("POST", "/wants", { source: "discogs", sourceId: ".." })).status).toBe(400);
    expect((await send("POST", "/wants", { source: "manual", title: "Demo", artist: "Us" })).status).toBe(400);
    expect((await send("POST", "/wants", { source: "discogs", sourceId: "404" })).status).toBe(404);
    expect((await send("PUT", `/wants/${id}`, { ...anyPressing, maxCents: -1 })).status).toBe(400);
    expect(await wants()).toHaveLength(1);
  });
});

describe("finding what was wanted", () => {
  it("moves the pressing from the wantlist to the collection, without looking it up again", async () => {
    const { want, own, wants, records, calls } = await wantlist();
    const id = await want(ferry);
    await want(glasshouse);
    const copyId = randomUUID();
    expect(await own(ferry, copyId)).toBe(id);
    expect(await own(ferry, copyId)).toBe(id);
    expect((await wants()).map(({ title }) => title)).toEqual(["Glasshouse"]);
    expect((await records()).map((record) => [record.id, record.copies.length])).toEqual([[id, 1]]);
    expect(calls.filter(({ url }) => url.pathname === "/releases/900")).toHaveLength(1);
  });

  it("takes another pressing only when any will do", async () => {
    const { send, want, own, wants, records } = await wantlist();
    const id = await want(ferry);
    await send("PUT", `/wants/${id}`, { ...anyPressing, anyPressing: false });
    const other = await own(reissue);
    expect((await wants()).map((w) => w.id)).toEqual([id]);

    await send("PUT", `/wants/${id}`, anyPressing);
    await send("POST", `/records/${other}/copies`, { ...emptyCopy, id: randomUUID() });
    expect(await wants()).toEqual([]);
    expect((await records()).map((record) => record.year)).toEqual([2014]);
  });

  it("stays on the wantlist when the copy here is deleted", async () => {
    const { send, want, own, wants, records } = await wantlist();
    const copy = randomUUID();
    const id = await own(ferry, copy);
    expect(await want(ferry)).toBe(id);
    await send("DELETE", `/copies/${copy}`);
    expect(await records()).toEqual([]);
    expect((await wants()).map((w) => w.id)).toEqual([id]);
  });

  it("notices what a Discogs import brings", async () => {
    const { send, get, want, wants, records } = await wantlist();
    const id = await want(ferry);
    await want(glasshouse);
    await send("POST", "/imports/discogs");
    const state = await vi.waitFor(async () => {
      const now = await get<DiscogsImport>("/imports/discogs");
      if (now.status !== "ready") throw new Error(now.status);
      return now;
    });
    expect(await (await send("POST", "/imports/discogs/add", { id: state.id, chosen: [] })).json()).toEqual({ added: 1 });
    expect((await records()).map((record) => record.id)).toEqual([id]);
    expect((await wants()).map(({ title }) => title)).toEqual(["Glasshouse"]);
  });
});
