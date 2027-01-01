import { asc } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { releases } from "../src/db/schema.ts";
import { Lookups } from "../src/lookups.ts";
import { YearFinder } from "../src/years.ts";
import { fakeFetch, testDatabase } from "./helpers.ts";

const GROUP = "aaaaaaaa-0000-4000-8000-000000000000";

async function finder(answers: Parameters<typeof fakeFetch>[0], token = true) {
  const { db } = await testDatabase();
  const { fetch, calls } = fakeFetch({ "/oauth/identity": { username: "erin" }, ...answers });
  const lookups = new Lookups(db, { fetch, minIntervalMs: 0 });
  if (token) await lookups.saveDiscogsToken("abcdefghijklmnopqrstuvwxyz");
  let id = 1;
  const add = (source: "discogs" | "musicbrainz" | "manual", albumId: string | null) =>
    db
      .insert(releases)
      .values({ source, sourceId: String(id++), albumId, title: "T", artist: "A", year: 2014, genres: [], barcodes: [], tracks: [], details: [] });
  const years = async () => (await db.select().from(releases).orderBy(asc(releases.id))).map(({ originalYear }) => originalYear);
  return { find: new YearFinder({ db, lookups }), add, years, calls };
}

describe("an album's first year", () => {
  it("comes from the album at its own source, once for all its pressings", async () => {
    const { find, add, years, calls } = await finder({ "/masters/70": { year: 1974 }, [`/release-group/${GROUP}`]: { "first-release-date": "1981-05-01" } });
    await add("discogs", "70");
    await add("discogs", "70");
    await add("musicbrainz", GROUP);
    await add("manual", null);
    await add("discogs", "404");
    const before = calls.length;
    await find.run();
    expect(await years()).toEqual([1974, 1974, 1981, null, null]);
    expect(calls).toHaveLength(before + 3);
    await find.run();
    expect(calls).toHaveLength(before + 3);
  });

  it("waits for a token, and for a source that is down", async () => {
    const without = await finder({ "/masters/70": { year: 1974 } }, false);
    await without.add("discogs", "70");
    await without.find.run();
    expect(without.calls).toHaveLength(0);

    const down = await finder({ "/masters/": new Error("no route"), [`/release-group/${GROUP}`]: { "first-release-date": "1981" } });
    for (let i = 0; i < 6; i++) await down.add("discogs", String(i));
    await down.add("musicbrainz", GROUP);
    const before = down.calls.length;
    await down.find.run();
    expect(down.calls).toHaveLength(before + 4);
    expect((await down.years()).at(-1)).toBe(1981);
  });

  it("is found for every album, however often the first ones fail", async () => {
    const { find, add, years } = await finder({ "/masters/9": new Error("no route"), "/masters/70": { year: 1974 } });
    for (const album of ["70", "91", "92", "93"]) await add("discogs", album);
    await find.run();
    expect(await years()).toEqual([null, null, null, null]);
    await find.run();
    expect(await years()).toEqual([1974, null, null, null]);
  });

  it("is looked up for a record someone just added before the rest of an import", async () => {
    const asked: string[] = [];
    const { find, add } = await finder({
      "/masters/": (url) => {
        asked.push(url.pathname);
        // Started here: a query runs when it is awaited.
        if (asked.length === 1) void (async () => await add("discogs", "4"))();
        return { year: 1974 };
      },
    });
    for (const album of ["1", "2", "3"]) await add("discogs", album);
    await find.run();
    expect(asked).toEqual(["/masters/3", "/masters/4", "/masters/2", "/masters/1"]);
  });
});
