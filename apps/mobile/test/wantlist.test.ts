import type { Album, Want } from "@vinylkrate/shared";
import { describe, expect, it } from "vitest";
import { lookingFor, shelve, toAlbum, wantStatus } from "../src/wantlist.ts";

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
  const pink = { year: 2017, format: "LP, Pink" };

  it("says what to look for, the price never at the end of a long line", () => {
    expect(lookingFor(want(1))).toEqual(["Any pressing"]);
    expect(lookingFor(want(1, { ...pink, originalYear: 1974, anyPressing: false }))).toEqual(["2017, LP, Pink · originally 1974"]);
    expect(lookingFor(want(1, { ...pink, originalYear: 1974 }))).toEqual(["Any pressing"]);
    expect(lookingFor(want(1, { ...pink, maxCents: 3000 }))).toEqual(["Any pressing, up to 30"]);
    expect(lookingFor(want(1, { maxCents: 3000, notes: "First pressing only" }))).toEqual(["Up to 30", "First pressing only"]);
    expect(lookingFor(want(1, { ...pink, anyPressing: false, maxCents: 2450, notes: "Mint" }))).toEqual(["2017, LP, Pink", "Up to 24.50", "Mint"]);
  });

  describe("compared with what was found", () => {
    const ferry = want(1, { ...pink, albumId: "70", title: "Night Ferry", artist: "Marla Quist" });
    const one = { ...ferry, anyPressing: false };
    const reissue = want(9, { ...ferry, id: 9, sourceId: "9" });
    const status = (wants: Want[], pressings: Want[], scanned: boolean, fields: Partial<Album> = {}) =>
      wantStatus({ album: { ...toAlbum(ferry), pressings, ...fields }, scanned }, wants);

    it("is the album, when any pressing will do", () => {
      expect(status([want(2), ferry], [reissue], true)).toEqual({ text: "It’s on your wantlist.", listed: true });
      expect(status([ferry], [reissue], false, { source: "musicbrainz", albumId: "x" }).listed).toBe(true);
      expect(status([ferry], [reissue], true, { albumId: "71" })).toEqual({ text: "It isn’t on your wantlist.", listed: false });
    });

    it("is only that pressing, when only one will do", () => {
      expect(status([one], [one], true)).toEqual({ text: "This is the pressing on your wantlist.", listed: true });
      expect(status([one], [reissue], true)).toEqual({ text: "The one on your wantlist is another pressing: 2017, LP, Pink.", listed: false });
      // A search, or a barcode that several pressings share, can't tell.
      for (const [pressings, scanned] of [
        [[one], false],
        [[reissue], false],
        [[one, reissue], true],
      ] as const) {
        expect(status([one], [...pressings], scanned)).toEqual({ text: "On your wantlist is one pressing: 2017, LP, Pink.", listed: true });
      }
    });
  });
});
