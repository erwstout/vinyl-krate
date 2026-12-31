import { randomUUID } from "node:crypto";
import { type AddRecord, type CollectionRecord, emptyCopy, type RecordPage } from "@vinylkrate/shared";
import { describe, expect, it, vi } from "vitest";
import { discogsRelease, musicBrainzRelease } from "./fixtures.ts";
import { fakeFetch, testApp } from "./helpers.ts";

const TOKEN = "abcdefghijklmnopqrstuvwxyz";
const discogs = { source: "discogs" as const, sourceId: "900" };
const newCopy = (fields: Partial<AddRecord["copy"]> = {}) => ({ ...emptyCopy, id: randomUUID(), ...fields });

async function collection() {
  const onRecordAdded = vi.fn();
  const onTokenSaved = vi.fn();
  const { fetch, calls } = fakeFetch({
    "/oauth/identity": { username: "erin" },
    "/releases/900": discogsRelease,
    [`/release/${musicBrainzRelease.id}`]: musicBrainzRelease,
  });
  const app = await testApp({ homeAssistant: false, fetch, onRecordAdded, onTokenSaved });
  const send = (method: string, path: string, body?: unknown) =>
    app.request(`/api${path}`, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const get = async <T>(path: string) => (await (await app.request(`/api${path}`)).json()) as T;
  await send("PUT", "/settings/discogs", { token: TOKEN });
  return { send, get, calls, onRecordAdded, onTokenSaved, records: () => get<CollectionRecord[]>("/records") };
}

it("tells the work that waits for a token when there is one", async () => {
  const { send, onTokenSaved } = await collection();
  expect(onTokenSaved).toHaveBeenCalledOnce();
  await send("PUT", "/settings/discogs", { token: "" });
  await send("DELETE", "/settings/discogs");
  expect(onTokenSaved).toHaveBeenCalledOnce();
});

describe("adding a record", () => {
  it("looks the pressing up once and keeps its details", async () => {
    const { send, get, records, calls, onRecordAdded } = await collection();
    const copy = newCopy({ recordCondition: "VG+", paidCents: 3800, boughtOn: "2026-03-12", boughtAt: " Corner Groove ", notes: "  " });
    const res = await send("POST", "/records", { release: discogs, copy });
    expect(res.status).toBe(201);
    const { id } = (await res.json()) as { id: number };
    expect(onRecordAdded).toHaveBeenCalledOnce();
    await send("POST", "/records", { release: discogs, copy: newCopy() });
    expect(calls.filter((c) => c.url.pathname === "/releases/900")).toHaveLength(1);

    const all = await records();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ id, title: "Night Ferry", coverPending: true, cover: null });
    expect(all[0]?.copies).toHaveLength(2);
    expect(all[0]?.copies[0]).toEqual({ ...copy, boughtAt: "Corner Groove", notes: null, addedAt: expect.any(String) });
    expect(await get<RecordPage>(`/records/${id}`)).toMatchObject({ sourceUrl: "https://www.discogs.com/release/900", tracks: [{ position: "A1" }, {}, {}] });
  });

  it("adds a copy once, however often the phone sends it", async () => {
    const { send, records } = await collection();
    const looked = { release: discogs, copy: newCopy() };
    const typed = { release: { source: "manual", title: "Demo", artist: "Us", label: null, catalogNumber: null, year: null }, copy: newCopy() };
    for (const body of [looked, typed]) {
      const answers = await Promise.all([1, 2, 3].map(async () => (await send("POST", "/records", body)).json()));
      expect(answers[1]).toEqual(answers[0]);
      expect(answers[2]).toEqual(answers[0]);
    }
    expect((await records()).map((r) => [r.title, r.copies.length])).toEqual([
      ["Night Ferry", 1],
      ["Demo", 1],
    ]);
  });

  it("takes what was corrected before sending it again", async () => {
    const { send, records } = await collection();
    const copy = newCopy({ paidCents: 100 });
    await send("POST", "/records", { release: discogs, copy });
    await send("POST", "/records", { release: discogs, copy: { ...copy, paidCents: 2500, crate: "Office" } });
    expect((await records()).map((r) => r.copies)).toEqual([[{ ...copy, paidCents: 2500, crate: "Office", addedAt: expect.any(String) }]]);
  });

  it("works with MusicBrainz too", async () => {
    const { send, records } = await collection();
    await send("POST", "/records", { release: { source: "musicbrainz", sourceId: musicBrainzRelease.id }, copy: newCopy() });
    expect((await records())[0]).toMatchObject({ source: "musicbrainz", title: "Glasshouse" });
  });

  it("adds nothing when the lookup fails or the values make no sense", async () => {
    const { send, records } = await collection();
    const statuses = [];
    for (const [release, copy] of [
      [{ ...discogs, sourceId: "404" }, newCopy()],
      [{ ...discogs, sourceId: ".." }, newCopy()],
      [{ source: "musicbrainz", sourceId: "900" }, newCopy()],
      [discogs, newCopy({ paidCents: -1 })],
      [discogs, newCopy({ boughtOn: "2026-02-30" })],
      [discogs, { ...newCopy(), id: "1" }],
      [{ source: "manual", title: " ", artist: "Us", label: null, catalogNumber: null, year: null }, newCopy()],
    ]) {
      const res = await send("POST", "/records", { release, copy });
      statuses.push(res.status);
      expect(await res.json()).toEqual({ error: expect.any(String) });
    }
    expect(statuses).toEqual([404, 400, 400, 400, 400, 400, 400]);
    expect(await records()).toEqual([]);
  });
});

describe("copies", () => {
  it("can be changed and deleted, and the last one takes the record along", async () => {
    const { send, records } = await collection();
    const [first, second] = [newCopy(), newCopy()];
    const { id } = (await (await send("POST", "/records", { release: discogs, copy: first })).json()) as { id: number };
    expect((await send("POST", `/records/${id}/copies`, second)).status).toBe(204);
    expect((await send("PUT", `/copies/${second.id}`, { ...emptyCopy, crate: "Shelf 2" })).status).toBe(204);
    expect((await records())[0]?.copies.map((c) => c.crate)).toEqual([null, "Shelf 2"]);

    expect((await send("DELETE", `/copies/${first.id}`)).status).toBe(204);
    expect(await records()).toHaveLength(1);
    expect((await send("DELETE", `/copies/${second.id}`)).status).toBe(204);
    expect(await records()).toEqual([]);
    expect((await send("DELETE", `/copies/${second.id}`)).status).toBe(204);
  });

  it("can be deleted many at once, which leaves copies that weren't chosen", async () => {
    const { send, records } = await collection();
    const [first, second, added, other] = [newCopy(), newCopy(), newCopy(), newCopy()];
    await send("POST", "/records", { release: discogs, copy: first });
    const id = (await records())[0]?.id;
    await send("POST", `/records/${id}/copies`, second);
    // Someone else added this one after the phone loaded the list.
    await send("POST", `/records/${id}/copies`, added);
    await send("POST", "/records", { release: { source: "musicbrainz", sourceId: musicBrainzRelease.id }, copy: other });
    // Far more than SQLite takes in one list, and most of them gone already.
    const ids = [first.id, second.id, other.id, ...Array.from({ length: 20_000 }, () => randomUUID())];
    for (let i = 0; i < 2; i++) expect((await send("POST", "/copies/delete", { ids })).status).toBe(204);
    expect((await records()).map((record) => [record.id, record.copies.map((copy) => copy.id)])).toEqual([[id, [added.id]]]);
    expect((await send("POST", "/copies/delete", { ids: [] })).status).toBe(400);
  });

  it("answers 404 for a record that is gone", async () => {
    const { send } = await collection();
    expect((await send("GET", "/records/12")).status).toBe(404);
    expect((await send("POST", "/records/12/copies", newCopy())).status).toBe(404);
    expect((await send("PUT", `/copies/${randomUUID()}`, emptyCopy)).status).toBe(404);
    expect((await send("GET", "/records/abc")).status).toBe(400);
  });
});

describe("other routes", () => {
  it("never hands out the token", async () => {
    const { get } = await collection();
    expect(await get("/settings/discogs")).toEqual({ username: "erin" });
  });

  it("only puts real IDs in a source's address", async () => {
    const { send, calls } = await collection();
    calls.length = 0;
    for (const path of ["discogs/%2E%2E", "discogs/..%2Fusers", "musicbrainz/70", "manual/70"]) {
      expect((await send("GET", `/lookups/${path}/pressings`)).status, path).toBeGreaterThanOrEqual(400);
    }
    expect(calls).toEqual([]);
  });

  it("asks for a real search or barcode", async () => {
    const { send } = await collection();
    for (const query of ["", "?q=a", "?barcode=12", "?barcode=abcdefgh"]) expect((await send("GET", `/lookups${query}`)).status, query).toBe(400);
  });

  it("only finds Discogs covers for Discogs records", async () => {
    const { send, get } = await collection();
    const add = async (release: unknown) => ((await (await send("POST", "/records", { release, copy: newCopy() })).json()) as { id: number }).id;
    expect(await get(`/records/${await add(discogs)}/discogs-cover`)).toEqual({ url: "https://i.discogs.com/front.jpeg" });
    expect(await get(`/records/${await add({ source: "musicbrainz", sourceId: musicBrainzRelease.id })}/discogs-cover`)).toEqual({ url: null });
  });
});
