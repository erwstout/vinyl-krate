import { describe, expect, it } from "vitest";
import { artistKey, groupByArtist, isSomeone } from "./artists.ts";

describe("artists", () => {
  it("keep their key: stored photos are found by it", () => {
    const keys = {
      "The Dialtones": "dialtones",
      "Sigur Rós": "sigur ros",
      "Earth, Wind & Fire": "earth wind and fire",
      "Guns N’ Roses": "guns n roses",
      "!!!": "!!!",
    };
    for (const [name, key] of Object.entries(keys)) expect(artistKey(name)).toBe(key);
  });

  it("are nobody in particular when a source only fills the name in", () => {
    for (const name of ["Various", "Various Artists", "Unknown artist", "[unknown]", "[traditional]", "No Artist"]) expect(isSomeone(name)).toBe(false);
    expect(isSomeone("Unknown Mortal Orchestra")).toBe(true);
  });

  it("have their records together, in the order they came", () => {
    const by = (id: number, artist: string) => ({ id, artist });
    const groups = groupByArtist([by(1, "Dialtones"), by(2, "Various"), by(3, "Can"), by(4, "The Dialtones")]);
    expect([...groups].map(([key, records]) => [key, records.map(({ id }) => id)])).toEqual([
      ["dialtones", [1, 4]],
      ["can", [3]],
    ]);
  });
});
