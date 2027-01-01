import { randomUUID } from "node:crypto";
import { type AddRecord, type CollectionRecord, type DiscogsImport, emptyCopy, type RecordPage } from "@vinylkrate/shared";
import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { releases } from "../src/db/schema.ts";
import { DetailsFinder } from "../src/details.ts";
import { DiscogsImporter } from "../src/discogsImport.ts";
import { Lookups } from "../src/lookups.ts";
import { discogsRelease } from "./fixtures.ts";
import { fakeFetch, testApp, testDatabase } from "./helpers.ts";

const TOKEN = "abcdefghijklmnopqrstuvwxyz";
const LONG_NAME = "Upstairs ".repeat(20).trim();
type Ready = Extract<DiscogsImport, { status: "ready" }>;

interface Item {
  release?: number;
  title?: string;
  master?: number;
  media?: string;
  notes?: { field_id: number; value: string }[];
  folder?: number;
  rating?: number;
  added?: string;
}
/** A copy as Discogs lists it. */
const item = (
  instance: number,
  { release = instance, title = `Title ${release}`, master = 0, media = "Vinyl", notes = [], folder = 1, rating = 0, added }: Item = {},
) => ({
  instance_id: instance,
  id: release,
  folder_id: folder,
  rating,
  date_added: added ?? `2020-01-01T00:00:${String(instance % 60).padStart(2, "0")}-08:00`,
  notes,
  basic_information: {
    id: release,
    title,
    year: 1974,
    master_id: master,
    artists: [{ name: "Marla Quist (2)", anv: "", join: "" }],
    labels: [{ name: "Fathom (3)", catno: "FTH-1" }],
    formats: [{ name: media, qty: "1", descriptions: ["LP"] }],
    genres: ["Folk"],
    thumb: `https://i.discogs.com/${release}.jpeg`,
  },
});

/** A server whose Discogs has these copies, 100 to a page. */
async function server(collection: unknown[], answers: Parameters<typeof fakeFetch>[0] = {}) {
  const database = await testDatabase();
  const { fetch, calls } = fakeFetch({
    "/oauth/identity": { username: "erin" },
    ...answers,
    "/collection/fields": {
      fields: [
        { id: 1, name: "Media Condition" },
        { id: 2, name: "Sleeve Condition" },
        { id: 3, name: "Notes" },
        { id: 4, name: "Paid" },
      ],
    },
    "/collection/folders/0/releases": (url: URL) => {
      const page = Number(url.searchParams.get("page"));
      return { pagination: { pages: Math.ceil(collection.length / 100), items: collection.length }, releases: collection.slice((page - 1) * 100, page * 100) };
    },
    "/collection/folders": {
      folders: [
        { id: 0, name: "All" },
        { id: 1, name: "Uncategorized" },
        { id: 7, name: "Jazz shelf" },
        { id: 8, name: LONG_NAME },
      ],
    },
    "/releases/900": discogsRelease,
  });
  const lookups = new Lookups(database.db, { fetch, minIntervalMs: 0 });
  const onAdded = vi.fn();
  const importer = new DiscogsImporter({ db: database.db, lookups, onAdded, retryWaitMs: 0 });
  const app = await testApp({ database, lookups, importer, homeAssistant: false });
  const send = async (method: string, path: string, body?: unknown) =>
    app.request(`/api${path}`, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const get = async <T>(path: string) => (await (await send("GET", path)).json()) as T;
  await send("PUT", "/settings/discogs", { token: TOKEN });
  const readAll = async () => {
    expect((await send("POST", "/imports/discogs")).status).toBe(200);
    return vi.waitFor(async () => {
      const state = await get<DiscogsImport>("/imports/discogs");
      expect(state.status).not.toBe("reading");
      return state;
    });
  };
  /** What was read last. */
  const reading = async () => ({ id: randomUUID() as string, ...(await get<Partial<Ready>>("/imports/discogs")) }).id;
  const post = async (chosen: number[] = [], id?: string) => send("POST", "/imports/discogs/add", { id: id ?? (await reading()), chosen });
  const add = async (chosen: number[] = []) => (await post(chosen)).json();
  const addByHand = (release: AddRecord["release"]) => send("POST", "/records", { release, copy: { ...emptyCopy, id: randomUUID() } });
  return {
    database,
    lookups,
    calls,
    send,
    get,
    add,
    post,
    addByHand,
    onAdded,
    review: async () => (await readAll()) as Ready,
    readAll,
    records: () => get<CollectionRecord[]>("/records"),
  };
}

describe("importing a Discogs collection", () => {
  it("reads every page, and adds nothing until told to", async () => {
    const { review, records, add, onAdded } = await server(Array.from({ length: 230 }, (_, i) => item(i + 1)));
    const state = await review();
    expect(state).toMatchObject({ total: 230, ready: 230, here: 0, choices: [], unreadable: 0 });
    expect(state.thumbs).toHaveLength(18);
    expect(await records()).toEqual([]);
    expect(onAdded).not.toHaveBeenCalled();
    expect(await add()).toEqual({ added: 230 });
    expect(onAdded).toHaveBeenCalledOnce();
    expect(await records()).toHaveLength(230);
  });

  it("only reads from Discogs", async () => {
    const methods: (string | undefined)[] = [];
    const { fetch } = fakeFetch({
      "/oauth/identity": { username: "erin" },
      "/collection/fields": { fields: [] },
      "/releases": { pagination: { pages: 1, items: 1 }, releases: [item(1)] },
      "/collection/folders": { folders: [] },
    });
    const watching = ((url: string, init?: RequestInit) => {
      methods.push(init?.method);
      return fetch(url, init);
    }) as typeof globalThis.fetch;
    const { db } = await testDatabase();
    const lookups = new Lookups(db, { fetch: watching, minIntervalMs: 0 });
    await lookups.saveDiscogsToken(TOKEN);
    const importer = new DiscogsImporter({ db, lookups });
    await importer.start();
    await vi.waitFor(async () => expect((await importer.state()).status).toBe("ready"));
    const { id } = (await importer.state()) as Ready;
    expect(await importer.add({ id, chosen: [] })).toEqual({ added: 1 });
    expect(new Set(methods)).toEqual(new Set([undefined]));
  });

  it("keeps what the owner wrote", async () => {
    const { review, add, records } = await server([
      item(1, {
        folder: 7,
        rating: 4,
        added: "2019-05-04T10:00:00-07:00",
        notes: [
          { field_id: 1, value: "Very Good Plus (VG+)" },
          { field_id: 2, value: "Generic" },
          { field_id: 3, value: " From Dad " },
          { field_id: 4, value: "12 euros" },
        ],
      }),
      item(2, {
        notes: [
          { field_id: 1, value: "Good Plus (G+)" },
          { field_id: 2, value: "Near Mint (NM or M-)" },
        ],
      }),
    ]);
    await review();
    await add();
    const [first, second] = await records();
    expect(first).toMatchObject({
      title: "Title 1",
      artist: "Marla Quist",
      label: "Fathom",
      catalogNumber: "FTH-1",
      year: 1974,
      format: "LP",
      detailsPending: true,
    });
    expect(first?.copies).toEqual([
      {
        ...emptyCopy,
        id: expect.any(String),
        recordCondition: "VG+",
        crate: "Jazz shelf",
        notes: "From Dad\nSleeve Condition: Generic\nPaid: 12 euros\nRating: 4 of 5",
        addedAt: "2019-05-04T17:00:00.000Z",
      },
    ]);
    // Grades VinylKrate doesn't have go one down, never up, and stay readable.
    expect(second?.copies[0]).toMatchObject({ recordCondition: "G", sleeveCondition: "NM", crate: null, notes: "Media Condition: Good Plus (G+)" });
  });

  it("never adds a copy twice, also when it is imported again later", async () => {
    const collection = [item(1), item(2)];
    const { review, add, records } = await server(collection);
    await review();
    expect(await Promise.all([add(), add()])).toEqual([{ added: 2 }, { added: 2 }]);
    collection.push(item(3));
    expect(await review()).toMatchObject({ total: 3, ready: 1, here: 2, choices: [] });
    expect(await add()).toEqual({ added: 1 });
    expect(await records()).toHaveLength(3);
  });

  it("recognizes records that were added here before", async () => {
    const { review, add, addByHand, records } = await server([item(1, { release: 900 }), item(2, { release: 900 }), item(3)]);
    await addByHand({ source: "discogs", sourceId: "900" });
    // One is here. The other is a second copy, or a mistake at Discogs.
    expect(await review()).toMatchObject({ ready: 1, here: 1, choices: [{ instanceId: 2, reason: "Listed more than once" }] });
    expect(await add([2])).toEqual({ added: 2 });
    expect((await records()).map((r) => [r.sourceId, r.copies.length])).toEqual([
      ["900", 2],
      ["3", 1],
    ]);
    expect(await review()).toMatchObject({ ready: 0, here: 3, choices: [] });
  });

  it("asks about other pressings, repeats and things that aren't records", async () => {
    const { review, add, addByHand, records } = await server([
      item(1, { title: "Night Ferry", master: 5 }),
      item(2, { media: "CD" }),
      item(3, { release: 30 }),
      item(4, { release: 30 }),
      item(5, { release: 50, master: 70 }),
      item(6, { media: "Shellac" }),
    ]);
    await addByHand({ source: "manual", title: "Night ferry", artist: "Marla Quist", label: null, catalogNumber: null, year: null });
    // Master 70.
    await addByHand({ source: "discogs", sourceId: "900" });
    const state = await review();
    expect(state.choices.map(({ instanceId, reason }) => [instanceId, reason])).toEqual([
      [1, "Another pressing is here already"],
      [2, "Listed as CD"],
      [4, "Listed more than once"],
      [5, "Another pressing is here already"],
    ]);
    expect(state).toMatchObject({ total: 6, ready: 2, here: 0 });
    // One that isn't in the list is ignored.
    expect(await add([4, 12345])).toEqual({ added: 3 });
    expect((await records()).find((r) => r.sourceId === "30")?.copies).toHaveLength(2);
  });

  it("doesn't ask about two pressings that Discogs lists both", async () => {
    const collection = [item(1, { release: 900, master: 70 })];
    const { review, addByHand } = await server(collection);
    await addByHand({ source: "discogs", sourceId: "900" });
    collection.push(item(2, { release: 901, master: 70 }));
    expect(await review()).toMatchObject({ ready: 1, here: 1, choices: [] });
  });

  it("asks before bringing back a copy that was deleted here", async () => {
    const { review, add, records, send } = await server([item(1), item(2)]);
    await review();
    await add();
    await send("DELETE", `/copies/${(await records())[0]?.copies[0]?.id}`);
    expect(await review()).toMatchObject({ ready: 0, here: 1, choices: [{ instanceId: 1, reason: "You deleted it here" }] });
    expect(await add()).toEqual({ added: 0 });
    expect(await review()).toMatchObject({ choices: [{ instanceId: 1 }] });
    expect(await add([1])).toEqual({ added: 1 });
  });

  it("recognizes a copy that was taken out and in again at Discogs, or corrected there", async () => {
    const collection = [item(1, { release: 10, master: 5 }), item(2, { release: 20, master: 6 })];
    const { review, add } = await server(collection);
    await review();
    await add();
    collection.splice(0, 2, item(3, { release: 10, master: 5 }), item(4, { release: 21, master: 6 }));
    expect(await review()).toMatchObject({ ready: 0, here: 1, choices: [{ instanceId: 4, reason: "Another pressing is here already" }] });
  });

  it("only adds from the list that was shown", async () => {
    const { review, post, records } = await server([item(1)]);
    const { id } = await review();
    await review();
    expect((await post([], id)).status).toBe(409);
    expect(await records()).toEqual([]);
  });

  it("reads again when the collection changes meanwhile", async () => {
    const collection = Array.from({ length: 150 }, (_, i) => item(i + 1));
    let changed = false;
    const { review, add, records } = await server([], {
      "/folders/0/releases": (url: URL) => {
        const page = Number(url.searchParams.get("page"));
        if (page === 2 && !changed) {
          changed = true;
          collection.shift();
        }
        return { pagination: { pages: 2, items: collection.length }, releases: collection.slice((page - 1) * 100, page * 100) };
      },
    });
    expect(await review()).toMatchObject({ total: 149, ready: 149, unreadable: 0 });
    await add();
    const ids = (await records()).map((r) => r.sourceId);
    // The first one went, and the one that moved from page 2 to page 1 isn't missing.
    expect([ids.includes("1"), ids.includes("101")]).toEqual([false, true]);
  });

  it("puts what doesn't fit in the notes", async () => {
    const { review, add, records } = await server([
      item(1, {
        folder: 8,
        notes: [
          { field_id: 1, value: "Fair (F)" },
          { field_id: 3, value: "x".repeat(6000) },
        ],
      }),
      item(2, { folder: 8 }),
    ]);
    await review();
    await add();
    const [long, short] = await records();
    expect(long?.copies[0]).toMatchObject({ recordCondition: "P" });
    expect(long?.copies[0]?.notes).toHaveLength(5000);
    expect(short?.copies[0]).toMatchObject({ crate: LONG_NAME.slice(0, 100), notes: `Folder: ${LONG_NAME}` });
  });

  it("says how many it couldn't read", async () => {
    const { review } = await server([item(1), { instance_id: "?" }]);
    expect(await review()).toMatchObject({ total: 2, ready: 1, unreadable: 1 });
  });

  it("handles an empty collection", async () => {
    const { review, add } = await server([]);
    expect(await review()).toMatchObject({ total: 0, ready: 0, choices: [] });
    expect(await add()).toEqual({ added: 0 });
  });

  it("asks again when Discogs is busy, and says so when that doesn't help", async () => {
    let calls = 0;
    const page = { pagination: { pages: 1, items: 1 }, releases: [item(1)] };
    const busy = () => new Response("", { status: 429 });
    const passes = await server([], { "/folders/0/releases": () => (++calls < 3 ? busy() : page) });
    expect(await passes.readAll()).toMatchObject({ status: "ready", ready: 1 });
    const stays = await server([], { "/folders/0/releases": busy });
    expect(await stays.readAll()).toEqual({ status: "failed", problem: expect.stringContaining("too busy") });
    expect((await stays.post()).status).toBe(409);
  });

  it("doesn't ask again after a clear no", async () => {
    const { readAll, calls } = await server([], { "/folders/0/releases": new Response("", { status: 403 }) });
    calls.length = 0;
    expect(await readAll()).toMatchObject({ status: "failed" });
    expect(calls).toHaveLength(1);
  });

  it("joins a reading that is going on, and drops it when the token is replaced", async () => {
    let asked = 0;
    let release = () => {};
    const waiting = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { fetch } = fakeFetch({
      "/oauth/identity": { username: "erin" },
      "/releases": () => ({ pagination: { pages: 3, items: 3 }, releases: [item(++asked)] }),
    });
    const slow = (async (url: string, init?: RequestInit) => {
      if (String(url).includes("/releases")) await waiting;
      return fetch(url, init);
    }) as typeof globalThis.fetch;
    const { db } = await testDatabase();
    const lookups = new Lookups(db, { fetch: slow, minIntervalMs: 0 });
    const importer = new DiscogsImporter({ db, lookups });
    const app = await testApp({ lookups, importer, homeAssistant: false });
    const save = () =>
      app.request("/api/settings/discogs", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: TOKEN }) });
    await save();
    await Promise.all([importer.start(), importer.start()]);
    expect((await save()).status).toBe(200);
    expect(await importer.state()).toMatchObject({ status: "failed" });
    release();
    await new Promise((resolve) => setTimeout(resolve, 50));
    // One reading, which stopped after the page it was at.
    expect(asked).toBe(1);
  });

  it("needs a token, and forgets what it read when that changes", async () => {
    const { send, review, get, post } = await server([item(1)]);
    await review();
    await send("DELETE", "/settings/discogs");
    expect(await get("/imports/discogs")).toMatchObject({ status: "failed" });
    expect((await post()).status).toBe(409);
    expect((await send("POST", "/imports/discogs")).status).toBe(409);
  });
});

describe("the details of imported records", () => {
  it("are looked up afterwards, and give the cover another chance", async () => {
    const { database, lookups, review, add, get, records } = await server([item(1, { release: 900 }), item(2, { release: 404 })]);
    await review();
    await add();
    await database.db.update(releases).set({ coverCheckedAt: "2026-01-01T00:00:00.000Z" });
    const onFound = vi.fn();
    await new DetailsFinder({ db: database.db, lookups, onFound }).run();
    expect(onFound).toHaveBeenCalledOnce();
    const [found, gone] = await records();
    expect(await get<RecordPage>(`/records/${found?.id}`)).toMatchObject({
      title: "Night Ferry",
      country: "UK",
      detailsPending: false,
      tracks: [{ position: "A1" }, {}, {}],
    });
    // Discogs doesn't have it any more, so what the import knew stays.
    expect(gone).toMatchObject({ title: "Title 404", detailsPending: false });
    expect((await database.db.select().from(releases).where(eq(releases.id, found!.id)).get())?.coverCheckedAt).toBeNull();
  });

  it("lead to a search for covers, also when the rest can't be looked up", async () => {
    const { database, lookups, review, add } = await server([item(1, { release: 404 }), item(2, { release: 405 })]);
    await review();
    await add();
    const status = vi.spyOn(lookups, "discogsStatus");
    status.mockResolvedValueOnce({ username: "erin" }).mockRejectedValueOnce(new Error("disk I/O error"));
    const onFound = vi.fn();
    await new DetailsFinder({ db: database.db, lookups, onFound }).run();
    expect(onFound).toHaveBeenCalledOnce();
  });

  it("keep the ID it was imported with, and a cover that was found", async () => {
    // Discogs answers with another ID after merging two entries.
    const { database, lookups, review, add, records } = await server([item(1, { release: 800 })], { "/releases/800": discogsRelease });
    await review();
    await add();
    await database.db.update(releases).set({ cover: "a.jpg", coverCheckedAt: "2026-01-01T00:00:00.000Z" });
    await new DetailsFinder({ db: database.db, lookups }).run();
    expect((await records())[0]).toMatchObject({ title: "Night Ferry", sourceId: "800" });
    expect((await database.db.select().from(releases).get())?.coverCheckedAt).not.toBeNull();
  });

  it("ask for the first year again when Discogs moved it to another album", async () => {
    const original = async (master: number) => {
      const { database, lookups, review, add } = await server([item(1, { release: 900, master })]);
      await review();
      await add();
      await database.db.update(releases).set({ originalYear: 1960, originalYearCheckedAt: "2026-01-01T00:00:00.000Z" });
      await new DetailsFinder({ db: database.db, lookups }).run();
      return database.db.select().from(releases).get();
    };
    expect(await original(70)).toMatchObject({ albumId: "70", originalYear: 1960, originalYearCheckedAt: expect.any(String) });
    for (const other of [71, 0]) expect(await original(other)).toMatchObject({ albumId: "70", originalYear: null, originalYearCheckedAt: null });
  });

  it("aren't held up by records that always fail or can't be read", async () => {
    const failing = new Response("", { status: 500 });
    const { database, lookups, review, add, records } = await server(
      [1, 2, 3, 4, 5].map((id) => item(id)),
      { "/releases/1": { ...discogsRelease, id: 1 }, "/releases/2": { id: "?" }, "/releases/3": failing, "/releases/4": failing, "/releases/5": failing },
    );
    await review();
    await add();
    const finder = new DetailsFinder({ db: database.db, lookups });
    const pending = async () => (await records()).filter((r) => r.detailsPending).map((r) => r.sourceId);
    await finder.run();
    expect(await pending()).toHaveLength(5);
    await finder.run();
    expect(await pending()).toEqual(["3", "4", "5"]);
  });

  it("wait while Discogs is down or there is no token", async () => {
    const down = await server(
      [1, 2, 3, 4, 5].map((id) => item(id)),
      { "discogs.com/releases/": new Error("no route") },
    );
    await down.review();
    await down.add();
    down.calls.length = 0;
    const finder = new DetailsFinder({ db: down.database.db, lookups: down.lookups });
    await finder.run();
    expect(down.calls).toHaveLength(3);
    await down.lookups.removeDiscogsToken();
    await finder.run();
    expect(down.calls).toHaveLength(3);
    expect((await down.records()).every((r) => r.detailsPending)).toBe(true);
  });
});
