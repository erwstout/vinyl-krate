import type { Album, Want } from "@vinylkrate/shared";
import { describe, expect, it } from "vitest";
import { lookingFor, shelve, toAlbum, wantFor } from "../src/wantlist.ts";

const want = (id: number, fields: Partial<Want> = {}): Want => ({
  id,
  source: "discogs",
  sourceId: String(id),
  albumId: null,
  title: `Title ${id}`,
  artist: `Artist ${id}`,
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
  anyPressing: true,
  maxCents: null,
  notes: null,
  addedAt: "2026-01-01T00:00:00Z",
  ...fields,
});

describe("the wantlist's order", () => {
  const wants = [
    want(1, { artist: "Vanta Drive", genres: ["Electronic", "Rock"] }),
    want(2, { artist: "Unknown" }),
    want(3, { artist: "The Dialtones", genres: ["Rock"] }),
    want(4, { artist: "Fennimore", genres: ["Electronic"] }),
  ];
  const ids = (sort: Parameters<typeof shelve>[1]) => shelve(wants, sort).map(({ genre, data }) => [genre, data.map(({ id }) => id)]);

  it("is a store's: by genre, then artist, and what has no genre last", () => {
    expect(ids("store")).toEqual([
      ["Electronic", [4, 1]],
      ["Rock", [3]],
      ["Other", [2]],
    ]);
  });

  it("can be by artist or newest first", () => {
    expect(ids("artist")).toEqual([[null, [3, 4, 2, 1]]]);
    expect(ids("newest")).toEqual([[null, [1, 2, 3, 4]]]);
  });
});

describe("a want", () => {
  it("says what to look for", () => {
    const pink = { year: 2017, format: "LP, Pink" };
    expect(lookingFor(want(1))).toBe("Any pressing");
    expect(lookingFor(want(1, { ...pink, maxCents: 3000 }))).toBe("Any pressing, up to 30");
    expect(lookingFor(want(1, { ...pink, anyPressing: false, maxCents: 2450 }))).toBe("2017, LP, Pink, up to 24.50");
    expect(lookingFor(want(1, { ...pink, originalYear: 1974, anyPressing: false }))).toBe("2017, LP, Pink · originally 1974");
    expect(lookingFor(want(1, { ...pink, originalYear: 1974 }))).toBe("Any pressing");
    expect(lookingFor(want(1, { anyPressing: false }))).toBe("This pressing only");
    expect(lookingFor(want(1, { notes: "First pressing only" }))).toBe("");
  });

  it("is found again by its album, whichever pressing turned up", () => {
    const ferry = want(1, { albumId: "70", title: "Night Ferry", artist: "Marla Quist" });
    const album = (fields: Partial<Album>): Album => ({ ...toAlbum(ferry), ...fields });
    expect(wantFor(album({ pressings: [want(9)] }), [want(2), ferry])).toBe(ferry);
    expect(wantFor(album({ source: "musicbrainz", albumId: "x" }), [ferry])).toBe(ferry);
    expect(wantFor(album({ albumId: "71" }), [ferry])).toBeUndefined();
  });
});
