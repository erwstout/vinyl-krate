import { artistKey, type CollectionRecord, conditions, isSomeone, plainText, type Want } from "@vinylkrate/shared";
import { byAlbum, compare } from "./collection.ts";
import { count, listed, releaseYear } from "./format.ts";

export interface Artist {
  key: string;
  /** As most of their records write it. */
  name: string;
  records: CollectionRecord[];
}

/** Everyone in the collection, those with the most records first. */
export function listArtists(records: CollectionRecord[]): Artist[] {
  const byKey = Map.groupBy(
    records.filter(({ artist }) => isSomeone(artist)),
    ({ artist }) => artistKey(artist),
  );
  return [...byKey]
    .map(([key, own]) => ({ key, name: usualName(own), records: own }))
    .sort((a, b) => b.records.length - a.records.length || compare(a.key, b.key));
}

function usualName(records: { artist: string }[]): string {
  const names = new Map<string, number>();
  for (const { artist } of records) names.set(artist, (names.get(artist) ?? 0) + 1);
  return [...names].sort(([, a], [, b]) => b - a)[0]?.[0] ?? "";
}

/** The artist someone is searching for: the only one whose name has every word. */
export function findArtist(artists: Artist[], query: string): Artist | undefined {
  const words = plainText(query).split(" ").filter(Boolean);
  if (words.length === 0) return undefined;
  const found = artists.filter(({ name }) => words.every((word) => ` ${plainText(name)}`.includes(` ${word}`)));
  return found.length === 1 ? found[0] : undefined;
}

/** Their records in order of release. Pressings of one album stay together, the oldest first. */
export const inReleaseOrder = (records: CollectionRecord[]): CollectionRecord[] =>
  byAlbum(
    [...records].sort((a, b) => releaseYear(a) - releaseYear(b) || compare(plainText(a.title), plainText(b.title)) || (a.year ?? 9999) - (b.year ?? 9999)),
  ).flat();

/** What is wanted by them, in order of release. */
export const wantsBy = (key: string, wants: Want[]): Want[] =>
  wants.filter(({ artist }) => artistKey(artist) === key).sort((a, b) => releaseYear(a) - releaseYear(b) || compare(plainText(a.title), plainText(b.title)));

/** "3 albums and 4 copies in your collection". */
export function ownedText(records: CollectionRecord[]): string {
  const copies = records.reduce((sum, record) => sum + record.copies.length, 0);
  return `${count(byAlbum(records).length, "album")} and ${count(copies, "copy", "copies")} in your collection`;
}

/** "2 copies, VG+ and NM". */
export function copiesText({ copies }: CollectionRecord): string {
  const grades = conditions.filter((grade) => copies.some(({ recordCondition }) => recordCondition === grade));
  return [count(copies.length, "copy", "copies"), listed(grades)].filter(Boolean).join(", ");
}

/** How large a name can be written: its longest word has to fit, and a long name in a few lines. */
export function nameSize(name: string, width: number): number {
  const longest = Math.max(...name.split(/\s+/).map((word) => word.length));
  // Capitals in this font are about two thirds as wide as they are high.
  return Math.round(Math.max(28, Math.min(name.length > 24 ? 46 : 64, width / (longest * 0.62))));
}
