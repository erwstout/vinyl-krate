import { type Album, type CollectionRecord, emptyCopy, recordPageSchema, sameAlbum } from "@vinylkrate/shared";
import { testRecord } from "@vinylkrate/shared/testing";
import { describe, expect, it } from "vitest";
import { asPage, byAlbum, choices, decadeName, filterRecords, letterOf, noFilters, sortRecords, withCopy, withoutCopies } from "../src/collection.ts";
import { bySide, formatPrice, listed, parsePrice, playingTime } from "../src/format.ts";
import { verdictOn } from "../src/ownership.ts";

let copies = 0;
const copy = (fields: Partial<CollectionRecord["copies"][number]> = {}) => ({
  ...emptyCopy,
  id: String(++copies),
  addedAt: `2026-01-01T00:00:${String(copies).padStart(2, "0")}Z`,
  ...fields,
});
const record = (id: number, fields: Partial<CollectionRecord> = {}): CollectionRecord => testRecord(id, { copies: [copy()], ...fields });
const ids = (records: CollectionRecord[]) => records.map((r) => r.id);

describe("sorting and filtering", () => {
  const records = [
    record(1, { artist: "The Dialtones", year: 1966, genres: ["Rock"], copies: [copy({ crate: "Office" })] }),
    record(2, { artist: "Bay Ensemble", year: null, genres: ["Jazz", "Folk"] }),
    record(3, { artist: "Électrique", title: "A Zoo", year: 1974, genres: ["Folk"], copies: [copy({ crate: "Shelf 2" }), copy({ crate: "Office" })] }),
  ];

  it("sorts like a record store", () => {
    expect(ids(sortRecords(records, "newest"))).toEqual([3, 2, 1]);
    expect(ids(sortRecords(records, "artist"))).toEqual([2, 1, 3]);
    expect(ids(sortRecords(records, "title"))).toEqual([1, 2, 3]);
    expect(ids(sortRecords(records, "year"))).toEqual([1, 3, 2]);
    // The list it was given is the app's cached one.
    expect(ids(records)).toEqual([1, 2, 3]);
    expect(records.map((r) => letterOf(r, "artist"))).toEqual(["D", "B", "E"]);
    expect(letterOf(record(4, { artist: "10cc" }), "artist")).toBe("#");
  });

  it("filters by any choice of a kind, and all kinds together", () => {
    expect(ids(filterRecords(records, noFilters))).toEqual([1, 2, 3]);
    expect(ids(filterRecords(records, { ...noFilters, genres: ["Rock", "Jazz"] }))).toEqual([1, 2]);
    expect(ids(filterRecords(records, { ...noFilters, crates: ["Office"], decades: [1970] }))).toEqual([3]);
    expect(choices(records)).toEqual({ genres: ["Folk", "Jazz", "Rock"], decades: [1960, 1970], crates: ["Office", "Shelf 2"] });
    expect([1960, 2000, 2010].map(decadeName)).toEqual(["60s", "2000s", "2010s"]);
  });

  it("puts pressings of an album together", () => {
    const same = { title: "Night Ferry", artist: "Marla Quist" };
    expect(byAlbum([record(1, same), record(2), record(3, same)]).map(ids)).toEqual([[1, 3], [2]]);
    // Two albums with one name, and one typed by hand.
    const blue = record(1, { ...same, albumId: "100" });
    const green = record(2, { ...same, albumId: "200" });
    expect(byAlbum([record(3, { ...same, source: "manual" }), blue, green]).map(ids)).toEqual([[3, 1], [2]]);
  });
});

describe("a large collection", () => {
  // Few names, so there are many alike: with and without an ID, and from two sources.
  const many = Array.from({ length: 4000 }, (_, i) => {
    const source = (["discogs", "musicbrainz", "manual"] as const)[i % 3]!;
    return record(i, {
      source,
      albumId: source === "manual" || i % 5 === 0 ? null : String(i % 700),
      title: `Title ${i % 900}`,
      artist: `The Artist ${i % 40}`,
    });
  });

  it("is put in albums like comparing each with all", () => {
    const some = many.slice(0, 1500);
    const albums: CollectionRecord[][] = [];
    for (const one of some) {
      const album = albums.find((others) => others.every((other) => sameAlbum(other, one)));
      if (album) album.push(one);
      else albums.push([one]);
    }
    expect(byAlbum(some).map(ids)).toEqual(albums.map(ids));
  });

  it("doesn't keep the phone busy", () => {
    const started = performance.now();
    byAlbum(many);
    sortRecords(many, "artist");
    // Took ten times this when every record was compared with every other. A phone is slower still.
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

it("shows a changed copy before the server is asked again", () => {
  const before = record(1, { copies: [copy({ id: "a", notes: "Old" }), copy({ id: "b" })] });
  const after = withCopy(before, "a", { ...emptyCopy, recordCondition: "NM" });
  expect(after.copies).toEqual([{ ...before.copies[0], notes: null, recordCondition: "NM" }, before.copies[1]]);
  expect(before.copies[0]?.notes).toBe("Old");
});

it("leaves out deleted records before the server is asked again", () => {
  const records = [record(1, { copies: [copy({ id: "a" }), copy({ id: "b" })] }), record(2, { copies: [copy({ id: "c" })] }), record(3)];
  const after = withoutCopies(records, ["a", "c", "gone already"]);
  expect(after).toEqual([{ ...records[0], copies: [records[0]?.copies[1]] }, records[2]]);
  expect(records[0]?.copies).toHaveLength(2);
});

describe("prices", () => {
  it.each<[string, number | null | undefined]>([
    ["", null],
    ["38", 3800],
    ["38.5", 3850],
    ["38,50", 3850],
    ["1,234.50", 123450],
    ["1.234", 123400],
    ["0.125", undefined],
    ["$38", undefined],
    ["3.8.1", undefined],
  ])("reads %j as %j", (text, cents) => expect(parsePrice(text)).toBe(cents));

  it("writes them so they can be read again", () => {
    expect(formatPrice(3805)).toBe("38.05");
    expect(formatPrice(null)).toBe("");
  });
});

describe("tracks", () => {
  const track = (position: string, duration = "", title = "x") => ({ position, title, duration });

  it("adds up only when every length is known", () => {
    expect(playingTime([track("A1", "4:12"), track("", ""), track("B1", "1:01:00")])).toBe(65);
    expect(playingTime([track("A1", "4:12"), track("A2")])).toBeNull();
    expect(playingTime([])).toBeNull();
  });

  it("groups them by side, with headings where they belong", () => {
    const sides = (positions: string[]) => bySide(positions.map((p) => track(p))).map(({ side, tracks }) => [side, tracks.length]);
    expect(sides(["A1", "A2", "", "B1", "B2.a"])).toEqual([
      ["A", 2],
      ["B", 3],
    ]);
    expect(sides(["A", "B"])).toEqual([
      ["A", 1],
      ["B", 1],
    ]);
    expect(sides(["1", "2", ""])).toEqual([[null, 3]]);
  });
});

describe("the verdict", () => {
  const album: Album = {
    source: "discogs",
    albumId: "70",
    title: "Night Ferry",
    artist: "Marla Quist",
    pressings: ["900", "901"].map((sourceId, i) => ({
      ...{ source: "discogs", sourceId, albumId: "70", title: "Night Ferry", artist: "Marla Quist", label: "Fathom", catalogNumber: `FTH-${i}` },
      ...{ year: 1974 + i, country: "UK", format: null, barcodes: [], thumb: null, cover: null },
    })),
  };
  const mine = record(1, { sourceId: "900", albumId: "70", year: 1974, country: "UK", copies: [copy({ recordCondition: "VG+", crate: "Shelf 2" }), copy()] });
  const other = record(2, { sourceId: "7", albumId: "70", year: 2014 });

  it("says what you have", () => {
    expect(verdictOn({ album, scanned: true }, [other, mine])).toMatchObject({
      headline: "You own this",
      text: "You have 2 copies of the 1974 UK pressing in VG+ (Shelf 2), and the 2014 pressing.",
      owned: [{ id: 1 }, { id: 2 }],
    });
  });

  it("only tells pressings apart after a scan", () => {
    expect(verdictOn({ album, scanned: true }, [other])).toMatchObject({
      headline: "You own another pressing",
      text: "Not this one. You have the 2014 pressing.",
    });
    expect(verdictOn({ album, scanned: false }, [other])).toMatchObject({ headline: "You own this", text: "You have the 2014 pressing." });
  });

  it("says what isn't yours", () => {
    expect(verdictOn({ album, scanned: true }, [])).toMatchObject({ headline: "Not yours yet", text: "1974, Fathom. 2 pressings found.", owned: [] });
    const one = { ...album, pressings: album.pressings.slice(1) };
    expect(verdictOn({ album: one, scanned: true }, [])?.text).toBe("1975, Fathom FTH-1.");
  });

  it("is gone when the record is", () => {
    expect(verdictOn({ recordIds: [2] }, [other])?.owned).toHaveLength(1);
    expect(verdictOn({ recordIds: [2] }, [mine])).toBeNull();
  });

  it("lists things the way people do", () => {
    expect([[], ["1974"], ["1974", "2014"], ["1", "2", "3"]].map(listed)).toEqual(["", "1974", "1974 and 2014", "1, 2 and 3"]);
  });
});

it("shows a record's page from the list while the server sends the rest", () => {
  const one = record(1);
  expect(recordPageSchema.parse(asPage(one))).toEqual({ ...one, tracks: [], details: [], sourceUrl: null });
});
