import { type AlbumOf, sameAlbum } from "@vinylkrate/shared";
import { expect, it } from "vitest";
import { Albums } from "../src/albums.ts";

it("finds an album among many exactly when sameAlbum says so", () => {
  const all: AlbumOf[] = [];
  for (const source of ["discogs", "musicbrainz", "manual"] as const)
    for (const albumId of [null, "1", "2"]) for (const title of ["Night Ferry", "Glasshouse"]) all.push({ source, albumId, title, artist: "Marla Quist" });
  for (const a of all) for (const b of all) expect(new Albums([a]).has(b), JSON.stringify([a, b])).toBe(sameAlbum(a, b));
});
