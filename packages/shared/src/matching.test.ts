import { describe, expect, it } from "vitest";
import { barcodeForms, sameBarcode } from "./barcodes.ts";
import type { Album, Pressing } from "./lookups.ts";
import { AlbumIndex, findOwned, plainText, recordsWithBarcode, sameAlbum, searchRecords, sortName } from "./matching.ts";
import type { CollectionRecord } from "./records.ts";

const record = (id: number, fields: Partial<CollectionRecord>): CollectionRecord => ({
  id,
  source: "discogs",
  sourceId: String(id),
  albumId: null,
  title: "Night Ferry",
  artist: "Marla Quist",
  label: "Fathom",
  catalogNumber: "FTH-1021",
  year: 1974,
  country: "UK",
  format: "LP",
  genres: [],
  barcodes: [],
  cover: null,
  thumb: null,
  color: null,
  coverPending: false,
  originalYear: null,
  detailsPending: false,
  copies: [],
  ...fields,
});

const album = (fields: Partial<Album>, sourceIds = ["900"]): Album => {
  const base = { source: "discogs" as const, albumId: "7", title: "Night Ferry", artist: "Marla Quist", ...fields };
  const pressing = { label: null, catalogNumber: null, year: null, country: null, format: null, barcodes: [], thumb: null, cover: null };
  return { ...base, pressings: sourceIds.map((sourceId): Pressing => ({ ...pressing, ...base, sourceId })) };
};

const ids = (records: CollectionRecord[]) => records.map((r) => r.id);

describe("barcodes", () => {
  it("tries a US barcode with and without the scanner's zero", () => {
    expect(barcodeForms("0720642442517")).toEqual(["0720642442517", "720642442517"]);
    expect(barcodeForms("7 20642-44251 7")).toEqual(["720642442517", "0720642442517"]);
    expect(barcodeForms("5099969944116")).toEqual(["5099969944116"]);
  });

  it("compares them whichever way they are written", () => {
    expect(sameBarcode("0720642442517", "7 20642 44251 7")).toBe(true);
    expect(sameBarcode("720642442517", "720642442518")).toBe(false);
    expect(sameBarcode("none", "")).toBe(false);
    expect(ids(recordsWithBarcode([record(1, { barcodes: ["720642442517"] }), record(2, {})], "0720642442517"))).toEqual([1]);
  });
});

describe("plain text", () => {
  it("ignores case, accents and punctuation, but keeps other scripts", () => {
    expect(plainText("Sigur Rós: Ágætis")).toBe("sigur ros agætis");
    expect(plainText("Don’t Stop & Go")).toBe("dont stop and go");
    expect(plainText("音楽図鑑")).toBe("音楽図鑑");
    expect(plainText("( )")).not.toBe(plainText("???"));
  });

  it("sorts bands without The", () => {
    expect(sortName("The Dialtones")).toBe("dialtones");
    expect(sortName("The The")).toBe("the");
    expect(sortName("A")).toBe("a");
  });
});

describe("searching the collection", () => {
  const records = [record(1, {}), record(2, { title: "Glasshouse", artist: "Inès Moreau", label: null, catalogNumber: "K 5" })];

  it("finds the start of every word, in any order", () => {
    expect(ids(searchRecords(records, "ferry marla"))).toEqual([1]);
    expect(ids(searchRecords(records, "ines gla"))).toEqual([2]);
    expect(ids(searchRecords(records, "marla glasshouse"))).toEqual([]);
    expect(ids(searchRecords(records, "  "))).toEqual([]);
  });

  it("finds catalog numbers however they are written", () => {
    expect(ids(searchRecords(records, "fth 1021"))).toEqual([1]);
    expect(ids(searchRecords(records, "FTH1021"))).toEqual([1]);
  });
});

describe("an index of albums", () => {
  it("answers like comparing with each of them", () => {
    const albums = (["discogs", "musicbrainz", "manual"] as const).flatMap((source) =>
      [null, "7", "8"].flatMap((albumId) =>
        ["Night Ferry", "Glasshouse"].map((title) => ({ source, albumId: source === "manual" ? null : albumId, artist: "Marla Quist", title })),
      ),
    );
    for (const a of albums) {
      for (const b of albums) {
        const index = new AlbumIndex([a, b]);
        for (const c of albums) expect(index.has(c), JSON.stringify({ a, b, c })).toBe(sameAlbum(a, c) || sameAlbum(b, c));
      }
    }
    expect(new AlbumIndex([]).has(albums[0]!)).toBe(false);
  });
});

describe("do I own this?", () => {
  it("tells the same pressing from another one", () => {
    const records = [record(1, { sourceId: "900", albumId: "7" }), record(2, { sourceId: "901", albumId: "7", title: "Night Ferry (Remastered)" })];
    const { exact, others } = findOwned(records, album({}));
    expect(ids(exact)).toEqual([1]);
    expect(ids(others)).toEqual([2]);
  });

  it("knows an album from the other source or typed by hand", () => {
    const records = [record(1, { source: "manual", sourceId: null, artist: "marla quist", title: "Night ferry" })];
    expect(ids(findOwned(records, album({ source: "musicbrainz", albumId: "x" })).others)).toEqual([1]);
  });

  it("tells albums with one name apart by their IDs", () => {
    const records = [record(1, { albumId: "8" }), record(2, { albumId: null })];
    expect(findOwned(records, album({}))).toEqual({ exact: [], others: [records[1]] });
  });

  it("doesn't mix up sources that use the same number, or albums without an ID", () => {
    const records = [record(1, { source: "musicbrainz", sourceId: "900", albumId: "7", title: "Other" }), record(2, { title: "Third" })];
    expect(findOwned(records, album({}))).toEqual({ exact: [], others: [] });
    expect(findOwned(records, album({ albumId: null }))).toEqual({ exact: [], others: [] });
  });
});
