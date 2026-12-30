import { randomUUID } from "node:crypto";
import { readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { ArtistPhotos } from "@vinylkrate/shared";
import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { PictureStore } from "../src/pictures.ts";
import { artists, copies, releases } from "../src/db/schema.ts";
import { PhotoFinder } from "../src/photos.ts";
import { MusicBrainz } from "../src/sources/musicbrainz.ts";
import { commonsPhotoName, textOf, Wikimedia } from "../src/sources/wikimedia.ts";
import { discogsRelease } from "./fixtures.ts";
import { fakeFetch, temporaryFolder, testApp, testDatabase } from "./helpers.ts";

const ALBUM = "aaaaaaaa-0000-4000-8000-000000000000";
const MARLA = "bbbbbbbb-0000-4000-8000-000000000000";
const jpeg = (last: number) => new Response(new Uint8Array([0xff, 0xd8, 0xff, last]));

const link = (type: string, resource: string, ended = false) => ({ type, ended, url: { resource } });
const commons = (extmetadata: object = {}) => ({
  query: {
    pages: [
      {
        title: "File:Marla Quist 1975.jpg",
        imageinfo: [
          {
            thumburl: "https://thumb.wikimedia.org/thumb/1280px-Marla.jpg?utm_source=commons.wikimedia.org",
            descriptionurl: "https://commons.wikimedia.org/wiki/File:Marla_Quist_1975.jpg",
            extmetadata,
          },
        ],
      },
    ],
  },
});
const credit = {
  Artist: { value: '<a href="//commons.wikimedia.org/wiki/User:Ada">Ada &amp; Theo</a>' },
  LicenseShortName: { value: "CC BY-SA 4.0" },
  LicenseUrl: { value: "https://creativecommons.org/licenses/by-sa/4.0" },
};

/** All the answers for a photo of Marla Quist that MusicBrainz links to. */
const answers = {
  "discogs.com/release/": { relations: [] },
  "discogs.com/master/70": { relations: [{ release_group: { id: ALBUM } }] },
  [`/ws/2/release-group/${ALBUM}`]: { "artist-credit": [{ name: "Marla Quist", artist: { id: MARLA } }] },
  [`/ws/2/artist/${MARLA}`]: { relations: [link("image", "https://commons.wikimedia.org/wiki/File:Marla_Quist_1975.jpg")] },
  "iiurlwidth=1280": commons(credit),
  "/1280px-Marla.jpg": jpeg(1),
  "/500px-Marla.jpg": jpeg(2),
};

async function finder(given: Parameters<typeof fakeFetch>[0]) {
  const database = await testDatabase();
  const { db } = database;
  const dir = temporaryFolder();
  const store = new PictureStore(dir);
  const { fetch, calls } = fakeFetch(given);
  const options = { fetch, minIntervalMs: 0 };
  const photos = new PhotoFinder({ db, store, fetch, musicBrainz: new MusicBrainz(options), wikimedia: new Wikimedia(options) });
  let sourceId = 900;
  const own = async (artist: string, row: Partial<typeof releases.$inferInsert> = {}) => {
    const values = { source: "discogs" as const, sourceId: String(sourceId++), albumId: "70", title: "Night Ferry", artist };
    const [release] = await db
      .insert(releases)
      .values({ ...values, genres: [], tracks: [], details: [], barcodes: [], ...row })
      .returning();
    await db.insert(copies).values({ id: randomUUID(), releaseId: release!.id });
    return release!.id;
  };
  return { photos, own, calls, dir, store, database, db };
}

describe("finding an artist's photo", () => {
  it("goes from the record to who made it to Wikimedia Commons, and keeps both sizes and the credit", async () => {
    const { photos, own, database } = await finder(answers);
    await own("Marla Quist");
    await photos.run();
    const app = await testApp({ database, photos, homeAssistant: false });
    const { searching, photos: found } = (await (await app.request("/api/artists/photos")).json()) as ArtistPhotos;
    expect(searching).toBe(false);
    expect(found).toEqual([
      {
        artist: "marla quist",
        photo: expect.stringMatching(/^\/api\/artists\/photos\/\w+\.jpg$/),
        thumb: expect.stringMatching(/^\/api\/artists\/photos\/\w+\.jpg$/),
        credit: {
          author: "Ada & Theo",
          license: "CC BY-SA 4.0",
          licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0",
          pageUrl: "https://commons.wikimedia.org/wiki/File:Marla_Quist_1975.jpg",
        },
      },
    ]);
    for (const [path, last] of [
      [found[0]!.photo, 1],
      [found[0]!.thumb, 2],
    ] as const) {
      const res = await app.request(path);
      expect(res.headers.get("content-type")).toBe("image/jpeg");
      expect(new Uint8Array(await res.arrayBuffer())[3]).toBe(last);
    }
    expect((await app.request("/api/artists/photos/nope.jpg")).status).toBe(404);
  });

  it("asks Wikidata when MusicBrainz has no photo that is free to use", async () => {
    const { photos, own, calls } = await finder({
      ...answers,
      [`/ws/2/artist/${MARLA}`]: {
        relations: [link("image", "https://upload.wikimedia.org/wikipedia/en/7/7c/Marla.jpg"), link("wikidata", "https://www.wikidata.org/wiki/Q42")],
      },
      "entity=Q42": {
        claims: {
          P18: [
            { rank: "deprecated", mainsnak: { datavalue: { value: "Someone else.jpg" } } },
            { rank: "normal", mainsnak: { datavalue: { value: "Old.jpg" } } },
            { rank: "preferred", mainsnak: { datavalue: { value: "Marla Quist 1975.jpg" } } },
          ],
        },
      },
    });
    await own("Marla Quist");
    await photos.run();
    expect((await photos.list()).photos).toHaveLength(1);
    expect(calls.flatMap(({ url }) => url.searchParams.get("titles") ?? [])).toEqual(["File:Marla Quist 1975.jpg"]);
  });

  it("takes Wikidata's photo when MusicBrainz' own isn't a picture it can keep", async () => {
    const { photos, own } = await finder({
      "titles=File:Marla.svg&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=1280": {
        query: {
          pages: [
            {
              imageinfo: [
                { thumburl: "https://upload.wikimedia.org/a.svg", descriptionurl: "https://commons.wikimedia.org/wiki/File:Marla.svg", extmetadata: credit },
              ],
            },
          ],
        },
      },
      "/a.svg": new Response("<svg>"),
      ...answers,
      [`/ws/2/artist/${MARLA}`]: {
        relations: [link("image", "https://commons.wikimedia.org/wiki/File:Marla.svg"), link("wikidata", "https://www.wikidata.org/wiki/Q42")],
      },
      "entity=Q42": { claims: { P18: [{ mainsnak: { datavalue: { value: "Marla Quist 1975.jpg" } } }] } },
    });
    await own("Marla Quist");
    await photos.run();
    expect((await photos.list()).photos[0]?.credit.pageUrl).toBe("https://commons.wikimedia.org/wiki/File:Marla_Quist_1975.jpg");
  });

  it("remembers that there is none, until there is a newer record to go by", async () => {
    for (const none of [{ claims: [] }, { claims: {} }, { error: { code: "no-such-entity" } }]) {
      const { photos, own, calls, db } = await finder({
        ...answers,
        [`/ws/2/artist/${MARLA}`]: { relations: [link("wikidata", "https://www.wikidata.org/wiki/Q42")] },
        "entity=Q42": none,
      });
      await own("Marla Quist");
      await photos.run();
      expect(await db.select().from(artists).get()).toMatchObject({ key: "marla quist", photo: null });
      const asked = calls.length;
      await photos.run();
      expect(calls).toHaveLength(asked);
      await own("Marla Quist");
      await photos.run();
      expect(calls.length).toBeGreaterThan(asked);
    }
  });

  it("tries again later when a source fails, and stops when they all do", async () => {
    const busy = await finder({ ...answers, "entity=Q42": { error: { code: "ratelimited" } }, "/1280px-Marla.jpg": new Response("", { status: 429 }) });
    await busy.own("Marla Quist");
    await busy.photos.run();
    expect(await busy.db.select().from(artists)).toEqual([]);
    expect((await busy.photos.list()).searching).toBe(false);

    const down = await finder({ "musicbrainz.org": new Error("no route") });
    for (let i = 0; i < 10; i++) await down.own(`Artist ${i}`);
    await down.photos.run();
    expect(down.calls).toHaveLength(3);
  });

  it("gets to everyone, however often the first ones fail", async () => {
    const { photos, own, db } = await finder({ "resource=https://www.discogs.com/release/66": new Error("no route") });
    for (let i = 0; i < 6; i++) await own(i < 3 ? `Odd ${i}` : `Artist ${i}`, { sourceId: i < 3 ? `66${i}` : String(i) });
    for (let i = 0; i < 3; i++) await own(`Odd ${i}`, { sourceId: `669${i}` });
    await photos.run();
    expect(await db.select().from(artists)).toHaveLength(0);
    await photos.run();
    expect((await db.select().from(artists)).map(({ key }) => key).sort()).toEqual(["artist 3", "artist 4", "artist 5"]);
  });

  it("looks again once the details of an imported record are in", async () => {
    const { photos, own, db } = await finder({
      ...answers,
      "discogs.com/master/70": { relations: [] },
      "barcode:": { releases: [{ id: ALBUM, title: "Night Ferry" }] },
      [`/ws/2/release/${ALBUM}`]: answers[`/ws/2/release-group/${ALBUM}`]!,
    });
    const id = await own("Marla Quist");
    await photos.run();
    expect((await photos.list()).photos).toHaveLength(0);
    const fetchedAt = new Date(Date.now() + 1).toISOString();
    await db
      .update(releases)
      .set({ barcodes: ["724384260958"], fetchedAt })
      .where(eq(releases.id, id));
    await photos.run();
    expect((await photos.list()).photos).toHaveLength(1);
  });

  it("keeps no photo whose license isn't clear", async () => {
    const { photos, own } = await finder({ ...answers, "iiurlwidth=1280": commons({ Artist: credit.Artist }) });
    await own("Marla Quist");
    await photos.run();
    expect((await photos.list()).photos).toHaveLength(0);
  });

  it("recognizes someone by several albums with one name, unless those are by different people", async () => {
    const OTHER = "cccccccc-0000-4000-8000-000000000000";
    for (const [second, found] of [
      [MARLA, 1],
      [OTHER, 0],
    ] as const) {
      const album = (id: string, artist: string, type: string) => ({
        id,
        title: "Night Ferry",
        "primary-type": type,
        "artist-credit": [{ name: "Marla Quist", artist: { id: artist } }],
      });
      const { photos, own } = await finder({
        ...answers,
        "/ws/2/release-group?": { "release-groups": [album(ALBUM, MARLA, "Album"), album(OTHER, second, "Single")] },
      });
      await own("Marla Quist", { source: "manual", sourceId: null, albumId: null });
      await photos.run();
      expect((await photos.list()).photos).toHaveLength(found);
    }
  });

  it("keeps a PNG as one", async () => {
    const png = new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]));
    const { photos, own, database } = await finder({ ...answers, "/1280px-Marla.jpg": png, "/500px-Marla.jpg": png });
    await own("Marla Quist");
    await photos.run();
    const path = (await photos.list()).photos[0]!.photo;
    expect(path).toMatch(/\.png$/);
    const app = await testApp({ database, photos, homeAssistant: false });
    expect((await app.request(path)).headers.get("content-type")).toBe("image/png");
  });

  it("waits as long as Wikimedia asks", async () => {
    let asked = 0;
    const busy = () => (++asked === 1 ? new Response("Too many", { status: 429, headers: { "Retry-After": "0.05" } }) : commons(credit));
    const { photos, own } = await finder({ ...answers, "iiurlwidth=1280": busy });
    await own("Marla Quist");
    await photos.run();
    expect(asked).toBe(2);
    expect((await photos.list()).photos).toHaveLength(1);
  });

  it("looks once for one artist, first for who has the most records, and never for compilations or wants", async () => {
    const { photos, own, db } = await finder({});
    await own("Kofi Addo");
    await own("The Dialtones");
    await own("Dialtones");
    await own("Various");
    const wanted = await own("Only Wanted");
    await db.delete(copies).where(eq(copies.releaseId, wanted));
    await photos.run();
    expect((await db.select().from(artists)).map(({ key }) => key)).toEqual(["dialtones", "kofi addo"]);
  });

  it("looks again for a photo whose file is gone", async () => {
    const { photos, own, dir } = await finder(answers);
    await own("Marla Quist");
    await photos.run();
    const names = readdirSync(dir).sort();
    rmSync(join(dir, names[0]!));
    photos.start();
    await vi.waitFor(() => expect(readdirSync(dir).sort()).toEqual(names));
    photos.stop();
  });

  it("deletes the photos of artists who are gone when it starts", async () => {
    const { photos, own, db, dir } = await finder(answers);
    const id = await own("Marla Quist");
    await photos.run();
    expect(readdirSync(dir)).toHaveLength(2);
    await db.delete(releases).where(eq(releases.id, id));
    photos.start();
    await vi.waitFor(async () => {
      expect(readdirSync(dir)).toEqual([]);
      expect(await db.select().from(artists)).toEqual([]);
    });
    photos.stop();
  });
});

describe("Discogs' photo of an artist", () => {
  it("is only pointed to", async () => {
    const { fetch } = fakeFetch({
      "/oauth/identity": { username: "erin" },
      "/releases/900": { ...discogsRelease, artists: [{ id: 5, name: "Marla Quist (2)" }] },
      "/artists/5": {
        images: [
          { type: "secondary", uri: "https://i.discogs.com/b.jpeg" },
          { type: "primary", uri: "https://i.discogs.com/a.jpeg" },
        ],
      },
    });
    const database = await testDatabase();
    const app = await testApp({ database, fetch, homeAssistant: false });
    const [release] = await database.db
      .insert(releases)
      .values({ source: "discogs", sourceId: "900", title: "Night Ferry", artist: "Marla Quist", genres: [], tracks: [], details: [], barcodes: [] })
      .returning();
    await database.db.insert(copies).values({ id: "1", releaseId: release!.id });
    const get = async () => (await app.request(`/api/records/${release!.id}/discogs-artist`)).json();
    expect(await get()).toEqual({ url: null });
    const headers = { "Content-Type": "application/json" };
    await app.request("/api/settings/discogs", { method: "PUT", headers, body: JSON.stringify({ token: "abcdefghijklmnopqrstuvwxyz" }) });
    expect(await get()).toEqual({ url: "https://i.discogs.com/a.jpeg" });
  });
});

describe("what Wikimedia writes", () => {
  it("only takes photos on Commons", () => {
    expect(commonsPhotoName("https://commons.wikimedia.org/wiki/File%3ABoards_of_Canada_1999.jpg")).toBe("Boards of Canada 1999.jpg");
    for (const other of [
      "https://upload.wikimedia.org/wikipedia/en/7/7c/K.jpg",
      "https://commons.wikimedia.org/wiki/Category:K",
      "https://commons.wikimedia.org/wiki/File:%",
      "x",
    ])
      expect(commonsPhotoName(other)).toBeNull();
  });

  it("becomes plain text", () => {
    expect(textOf("<div><style>.a{}</style><b>J&#246;rg</b><br>&lt;press&gt;&nbsp;&#x41;</div>\n")).toBe("Jörg <press> A");
    expect(textOf("<span></span>")).toBeNull();
    expect(textOf('Unknown author<span style="display: none;">Unknown author</span>')).toBe("Unknown author");
    expect(textOf("<".repeat(1_000_000))).toHaveLength(200);
  });
});
