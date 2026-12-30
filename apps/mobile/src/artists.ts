import { artistKey, type CollectionRecord, conditions, groupByArtist, plainText, type Want } from "@vinylkrate/shared";
import { byAlbum, compare } from "./collection.ts";
import { count, listed, releaseYear } from "./format.ts";

export interface Artist {
  key: string;
  /** As most of their records write it. */
  name: string;
  records: CollectionRecord[];
}

/** The artists of a collection, for as long as that is in use. The tab and every artist's page ask for them. */
const listedArtists = new WeakMap<CollectionRecord[], Artist[]>();

/** Everyone in the collection, those with the most records first. */
export function listArtists(records: CollectionRecord[]): Artist[] {
  const listed = listedArtists.get(records) ?? sortedArtists(records);
  listedArtists.set(records, listed);
  return listed;
}

function sortedArtists(records: CollectionRecord[]): Artist[] {
  return [...groupByArtist(records)]
    .map(([key, own]) => ({ key, name: usualName(own), records: own }))
    .sort((a, b) => b.records.length - a.records.length || compare(a.key, b.key));
}

function usualName(records: { artist: string }[]): string {
  const names = new Map<string, number>();
  for (const { artist } of records) names.set(artist, (names.get(artist) ?? 0) + 1);
  return [...names].sort(([, a], [, b]) => b - a)[0]?.[0] ?? "";
}

/** The artist someone is searching for: who has exactly this name, or else the only one whose name has every word. */
export function findArtist(artists: Artist[], query: string): Artist | undefined {
  const words = plainText(query).split(" ").filter(Boolean);
  if (words.length === 0) return undefined;
  const key = artistKey(query);
  const exact = artists.find((artist) => artist.key === key);
  if (exact) return exact;
  const found = artists.filter(({ name }) => words.every((word) => ` ${plainText(name)}`.includes(` ${word}`)));
  return found.length === 1 ? found[0] : undefined;
}

type Dated = Pick<CollectionRecord, "title" | "year" | "originalYear">;
const byRelease = (a: Dated, b: Dated) => releaseYear(a) - releaseYear(b) || compare(plainText(a.title), plainText(b.title));

/** Their records in order of release. Pressings of one album stay together, the oldest first. */
export const inReleaseOrder = (records: CollectionRecord[]): CollectionRecord[] =>
  byAlbum([...records].sort(byRelease)).flatMap((pressings) => [...pressings].sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999)));

/** What is wanted by them, in order of release. */
export const wantsBy = (key: string, wants: Want[]): Want[] => wants.filter(({ artist }) => artistKey(artist) === key).sort(byRelease);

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
