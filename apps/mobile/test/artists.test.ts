import type { CollectionRecord, Copy, Want } from "@vinylkrate/shared";
import { emptyCopy } from "@vinylkrate/shared";
import { withOriginal } from "../src/format.ts";
import { describe, expect, it } from "vitest";
import { copiesText, findArtist, inReleaseOrder, listArtists, nameSize, ownedText, wantsBy } from "../src/artists.ts";

const copy = (fields: Partial<Copy> = {}): Copy => ({ ...emptyCopy, id: "1", addedAt: "2026-01-01T00:00:00Z", ...fields });
const record = (id: number, artist: string, fields: Partial<CollectionRecord> = {}): CollectionRecord => ({
  id,
  source: "discogs",
  sourceId: String(id),
  albumId: null,
  title: `Title ${id}`,
  artist,
  label: null,
  catalogNumber: null,
  year: null,
  country: null,
  format: null,
  genres: [],
  barcodes: [],
  cover: null,
  thumb: null,
  color: null,
  coverPending: false,
  originalYear: null,
  detailsPending: false,
  copies: [copy()],
  ...fields,
});

describe("the artists", () => {
  const artists = listArtists([
    record(1, "Vanta Drive"),
    record(2, "Dialtones"),
    record(3, "The Dialtones"),
    record(4, "The Dialtones"),
    record(5, "Fennimore"),
    record(6, "Various"),
  ]);

  it("are one for every spelling, with the most records first, and no compilations", () => {
    expect(artists.map(({ name, records }) => [name, records.length])).toEqual([
      ["The Dialtones", 3],
      ["Fennimore", 1],
      ["Vanta Drive", 1],
    ]);
  });

  it("are found by the start of each word, when only one fits", () => {
    expect(findArtist(artists, "dial")?.name).toBe("The Dialtones");
    expect(findArtist(artists, "drive van")?.name).toBe("Vanta Drive");
    for (const query of ["", "tones", "e x"]) expect(findArtist(artists, query)).toBeUndefined();
    const queens = listArtists([record(1, "Queen"), record(2, "Queens of the Stone Age")]);
    expect(findArtist(queens, "quee")).toBeUndefined();
    expect(findArtist(queens, "queen")?.name).toBe("Queen");
  });
});

describe("an artist's page", () => {
  const records = [
    record(1, "Marla Quist", { title: "Home by Water", year: 1981 }),
    record(2, "Marla Quist", { title: "Night Ferry", albumId: "70", year: 2014 }),
    record(3, "Marla Quist", { title: "Untitled" }),
    record(4, "Marla Quist", { title: "Night Ferry", albumId: "70", year: 1974, copies: [copy({ recordCondition: "VG+" }), copy({ recordCondition: "NM" })] }),
  ];

  it("has the records in order of release, with the pressings of an album together", () => {
    expect(inReleaseOrder(records).map(({ id }) => id)).toEqual([4, 2, 1, 3]);
  });

  it("puts a repressing at the year its album first came out", () => {
    const reissue = record(5, "Marla Quist", { title: "Small Hours", year: 2020, originalYear: 1979 });
    expect(inReleaseOrder([...records, reissue]).map(({ id }) => id)).toEqual([4, 2, 5, 1, 3]);
    expect(withOriginal("2020, UK", reissue)).toBe("2020, UK · originally 1979");
    expect(withOriginal("", { year: null, originalYear: 1979 })).toBe("originally 1979");
    for (const originalYear of [2020, 2021, null]) expect(withOriginal("2020", { year: 2020, originalYear })).toBe("2020");
  });

  it("has the oldest pressing of an album first, also when only one of them says when that came out", () => {
    const pressing = (id: number, title: string, year: number, originalYear: number | null) =>
      record(id, "Marla Quist", { title, albumId: "70", year, originalYear });
    expect(inReleaseOrder([pressing(1, "Night Ferry", 2014, 1973), pressing(2, "Night Ferry", 1974, null)]).map(({ id }) => id)).toEqual([2, 1]);
  });

  it("counts albums and copies", () => {
    expect(ownedText(records)).toBe("3 albums and 5 copies in your collection");
    expect(ownedText([records[0]!])).toBe("1 album and 1 copy in your collection");
    expect(copiesText(records[3]!)).toBe("2 copies, NM and VG+");
    expect(copiesText(records[0]!)).toBe("1 copy");
  });

  it("has what is wanted by them", () => {
    const want = (id: number, artist: string, year: number | null): Want => {
      const { copies: _copies, detailsPending: _detailsPending, ...facts } = record(id, artist, { year });
      return { ...facts, source: "discogs", sourceId: String(id), anyPressing: true, maxCents: null, notes: null, addedAt: "2026-01-01T00:00:00Z" };
    };
    expect(wantsBy("dialtones", [want(1, "The Dialtones", null), want(2, "Fennimore", 1970), want(3, "Dialtones", 1980)]).map(({ id }) => id)).toEqual([3, 1]);
  });

  it("writes short names large and fits long words", () => {
    expect(nameSize("Marla Quist", 358)).toBe(64);
    expect(nameSize("Godspeed You! Black Emperor", 358)).toBe(46);
    expect(nameSize("Einstürzende Neubauten", 358)).toBeLessThan(50);
  });
});
