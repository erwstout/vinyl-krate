import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { encode } from "jpeg-js";
import { describe, expect, it, vi } from "vitest";
import { coverColor } from "../src/coverColor.ts";
import { CoverFinder } from "../src/covers.ts";
import { PictureStore } from "../src/pictures.ts";
import { copies, releases } from "../src/db/schema.ts";
import { MusicBrainz } from "../src/sources/musicbrainz.ts";
import { fakeFetch, temporaryFolder, testApp, testDatabase } from "./helpers.ts";

/** A JPEG in one color, with a white border. */
function picture(r: number, g: number, b: number, size = 60) {
  const data = Buffer.alloc(size * size * 4, 255);
  for (let y = 5; y < size - 5; y++) for (let x = 5; x < size - 5; x++) data.set([r, g, b], (y * size + x) * 4);
  return new Uint8Array(encode({ width: size, height: size, data }, 90).data);
}
const jpeg = (bytes: Uint8Array) => new Response(new Uint8Array(bytes), { headers: { "Content-Type": "image/jpeg" } });

const ALBUM = "aaaaaaaa-0000-4000-8000-000000000000";
const PRESSING = "cccccccc-0000-4000-8000-000000000000";
const release = { title: "Night Ferry", artist: "Marla Quist", genres: [], tracks: [], details: [], barcodes: [] };

async function finder(answers: Parameters<typeof fakeFetch>[0], row: Partial<typeof releases.$inferInsert> = {}) {
  const database = await testDatabase();
  await database.db.insert(releases).values({ ...release, source: "discogs", sourceId: "900", albumId: "70", ...row });
  const dir = temporaryFolder();
  const store = new PictureStore(dir);
  const { fetch, calls } = fakeFetch(answers);
  const find = new CoverFinder({ db: database.db, store, fetch, musicBrainz: new MusicBrainz({ fetch, minIntervalMs: 0 }) });
  return { find, dir, store, database, calls, saved: async () => (await database.db.select().from(releases).get())! };
}

describe("finding a cover", () => {
  it("follows the Discogs album to the Cover Art Archive and keeps both sizes", async () => {
    const { find, saved, store, database } = await finder({
      "discogs.com/release/900": { relations: [] },
      "discogs.com/master/70": { relations: [{ release_group: { id: ALBUM } }] },
      [`/release-group/${ALBUM}/front-1200`]: jpeg(picture(20, 60, 160, 90)),
      [`/release-group/${ALBUM}/front-500`]: jpeg(picture(20, 60, 160)),
    });
    await find.run();
    const row = await saved();
    expect(row).toMatchObject({ cover: expect.stringMatching(/\.jpg$/), thumb: expect.stringMatching(/\.jpg$/), color: expect.stringMatching(/^#/) });
    expect(row.cover).not.toBe(row.thumb);

    await database.db.insert(copies).values({ id: "1", releaseId: row.id });
    const app = await testApp({ database, covers: store, homeAssistant: false });
    const [record] = (await (await app.request("/api/records")).json()) as { thumb: string; coverPending: boolean }[];
    expect(record?.coverPending).toBe(false);
    const res = await app.request(record!.thumb);
    expect(res.headers.get("content-type")).toBe("image/jpeg");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(picture(20, 60, 160));
    for (const path of ["/api/covers/nope.jpg", "/api/covers/..%2F..%2Fvinylkrate.db"]) expect((await app.request(path)).status).toBe(404);
  });

  it("starts with the newest record", async () => {
    const { find, database, calls } = await finder({}, { source: "manual", sourceId: null });
    await database.db.insert(releases).values({ ...release, title: "Glasshouse", source: "manual" });
    await find.run();
    expect(calls.map(({ url }) => /Glasshouse|Night Ferry/.exec(url.searchParams.get("query") ?? "")?.[0])).toEqual(["Glasshouse", "Night Ferry"]);
  });

  it("looks again when an import's details came in during the search", async () => {
    let details: Promise<unknown> | undefined;
    const { find, saved, database } = await finder({
      "discogs.com/release/900": () => {
        // Started here and once: a query runs each time it is awaited.
        details = (async () => {
          await database.db.update(releases).set({ barcodes: ["5012345678900"], fetchedAt: "2026-01-01T00:00:00.000Z", coverCheckedAt: null });
        })();
        return { relations: [] };
      },
    });
    await find.run();
    await details;
    expect((await saved()).coverCheckedAt).toBeNull();
    await find.run();
    expect((await saved()).coverCheckedAt).not.toBeNull();
  });

  it("only takes an album by name when artist and title are the same", async () => {
    const answers = (artist: string) => ({
      "/ws/2/release-group": { "release-groups": [{ id: ALBUM, title: "Night ferry", "artist-credit": [{ name: artist }] }] },
      [`/release-group/${ALBUM}/`]: jpeg(picture(200, 30, 30)),
    });
    const same = await finder(answers("marla quist"), { source: "manual", sourceId: null });
    await same.find.run();
    expect((await same.saved()).cover).not.toBeNull();
    const other = await finder(answers("Marla Quist Trio"), { source: "manual", sourceId: null });
    await other.find.run();
    expect(await other.saved()).toMatchObject({ cover: null, coverCheckedAt: expect.any(String) });
  });

  it("keeps a record waiting when nobody answers, and doesn't ask again once it knows", async () => {
    const { find, saved, calls } = await finder({ "musicbrainz.org": new Error("no route") });
    await find.run();
    expect((await saved()).coverCheckedAt).toBeNull();

    const settled = await finder({});
    await settled.find.run();
    const asked = settled.calls.length;
    await settled.find.run();
    expect(settled.calls).toHaveLength(asked);
    expect(calls.length).toBeGreaterThan(0);
  });

  it("doesn't store something that isn't a JPEG", async () => {
    const { find, saved, dir } = await finder({ "/front-": new Response("<html>") }, { source: "musicbrainz", sourceId: PRESSING, albumId: null });
    await find.run();
    expect((await saved()).cover).toBeNull();
    expect(readdirSync(dir)).toEqual([]);
  });

  it("doesn't guess between two albums with one name, but passes over a single", async () => {
    const named = (types: string[]) => ({
      "/ws/2/release-group": {
        "release-groups": types.map((type, i) => ({
          id: i === 0 ? ALBUM : PRESSING,
          title: "Night Ferry",
          "primary-type": type,
          "artist-credit": [{ name: "Marla Quist" }],
        })),
      },
      [`/release-group/${ALBUM}/`]: jpeg(picture(200, 30, 30)),
    });
    for (const [types, found] of [
      [["Album", "Single"], true],
      [["Album", "Album"], false],
    ] as const) {
      const { find, saved } = await finder(named([...types]), { source: "manual", sourceId: null });
      await find.run();
      expect((await saved()).cover !== null).toBe(found);
    }
  });

  it("goes on to the album when the pressing's cover was taken down or fails", async () => {
    for (const status of [403, 500]) {
      const { find, saved } = await finder(
        { [`/release/${PRESSING}/`]: new Response("", { status }), [`/release-group/${ALBUM}/`]: jpeg(picture(1, 2, 200)) },
        { source: "musicbrainz", sourceId: PRESSING, albumId: ALBUM },
      );
      await find.run();
      expect((await saved()).cover, String(status)).not.toBeNull();
    }
    // Taken down is an answer. A failure isn't.
    for (const [status, settled] of [
      [403, true],
      [500, false],
    ] as const) {
      const { find, saved } = await finder({ "/front-": new Response("", { status }) }, { source: "musicbrainz", sourceId: PRESSING, albumId: ALBUM });
      await find.run();
      expect((await saved()).coverCheckedAt !== null, String(status)).toBe(settled);
    }
  });

  it("stops reading a picture that never ends", async () => {
    let sent = 0;
    const chunk = new Uint8Array(1024 * 1024).fill(0xff);
    const endless = () => new Response(new ReadableStream({ pull: (stream) => (++sent > 500 ? stream.close() : stream.enqueue(chunk)) }));
    const database = await testDatabase();
    await database.db.insert(releases).values({ ...release, source: "musicbrainz", sourceId: PRESSING });
    const fetch = (async () => endless()) as typeof globalThis.fetch;
    const store = new PictureStore(temporaryFolder());
    await new CoverFinder({ db: database.db, store, fetch, musicBrainz: new MusicBrainz({ fetch, minIntervalMs: 0 }) }).run();
    expect(sent).toBeLessThan(40);
    expect((await database.db.select().from(releases).get())?.cover).toBeNull();
  });

  it("never downloads or keeps a picture from Discogs", async () => {
    const { find, calls } = await finder({
      "discogs.com/release/900": { relations: [] },
      "discogs.com/master/70": { relations: [{ release_group: { id: ALBUM } }] },
      [`/release-group/${ALBUM}/`]: jpeg(picture(20, 60, 160)),
    });
    await find.run();
    expect(new Set(calls.map(({ url }) => url.host))).toEqual(new Set(["musicbrainz.org", "coverartarchive.org"]));
  });

  it("stops when nobody answers, and starts with the others the next time", async () => {
    const { find, database, calls } = await finder({ "musicbrainz.org": new Error("no route") }, { source: "manual", sourceId: null });
    for (let i = 0; i < 9; i++) await database.db.insert(releases).values({ ...release, title: `Title ${i}`, source: "manual" });
    await find.run();
    expect(calls).toHaveLength(3);
    await find.run();
    const asked = calls.map(({ url }) => /Title \d/.exec(url.searchParams.get("query") ?? "")?.[0]);
    expect(asked).toEqual(["Title 8", "Title 7", "Title 6", "Title 5", "Title 4", "Title 3"]);
  });

  it("looks again for a cover whose file is gone, as after restoring an older database", async () => {
    const answers = { "discogs.com/release/900": { relations: [{ release: { id: PRESSING } }] }, "/front-": jpeg(picture(20, 60, 160)) };
    const { find, saved, store } = await finder(answers, {
      cover: `${"a".repeat(32)}.jpg`,
      thumb: `${"b".repeat(32)}.jpg`,
      coverCheckedAt: "2026-01-01T00:00:00Z",
    });
    find.start();
    await vi.waitFor(async () => expect(await store.read((await saved()).cover ?? "")).not.toBeNull());
    find.stop();
  });

  it("keeps the cover of a record added while it is still clearing out files", async () => {
    const { find, store, dir } = await finder({
      "discogs.com/release/900": { relations: [{ release: { id: PRESSING } }] },
      "/front-": jpeg(picture(20, 60, 160)),
    });
    const keepOnly = store.keepOnly.bind(store);
    const cleaned = new Promise<void>((done) => {
      store.keepOnly = async (used) => {
        // Long enough for a search that doesn't wait.
        await new Promise((resolve) => setTimeout(resolve, 50));
        const missing = await keepOnly(used);
        done();
        return missing;
      };
    });
    find.start();
    await Promise.all([find.run(), cleaned]);
    find.stop();
    expect(readdirSync(dir)).toHaveLength(1);
  });

  it("clears out files no record uses when it starts", async () => {
    const { find, store, dir, database } = await finder({}, { coverCheckedAt: "2026-01-01T00:00:00Z" });
    const [cover, thumb] = [await store.save(picture(1, 2, 3)), await store.save(picture(3, 2, 1))];
    await database.db.update(releases).set({ cover, thumb });
    await store.save(picture(9, 9, 9));
    writeFileSync(join(dir, "left-over.tmp"), "x");
    find.start();
    await vi.waitFor(() => expect(readdirSync(dir).sort()).toEqual([cover, thumb].sort()));
    find.stop();
  });
});

describe("the record page's color", () => {
  it("is the cover's main color, made dark", () => {
    const [r, g, b] = coverColor(picture(20, 60, 200))!
      .match(/\w\w/g)!
      .map((hex) => Number.parseInt(hex, 16)) as [number, number, number];
    expect(b).toBeGreaterThan(r);
    expect(b).toBeGreaterThan(g);
    expect(Math.max(r, g, b)).toBeLessThan(64);
  });

  it("stays gray for a gray cover, and gives up on a broken one", () => {
    const [r, g, b] = coverColor(picture(90, 90, 90))!.match(/\w\w/g)!;
    expect(r).toBe(g);
    expect(g).toBe(b);
    expect(coverColor(new Uint8Array([0xff, 0xd8, 0xff]))).toBeNull();
  });
});
