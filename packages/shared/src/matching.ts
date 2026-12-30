import { sameBarcode } from "./barcodes.ts";
import type { Album } from "./lookups.ts";
import type { CollectionRecord } from "./records.ts";

/** What plainText made before. Sorting and searching thousands of records ask for the same names over and over, which takes a phone seconds. */
const plainTexts = new Map<string, string>();
/** Far more than a large collection has names, so only something endless ever reaches it. */
const MAX_PLAIN_TEXTS = 50_000;

/** Text for comparing: no case, accents or punctuation. "Sigur Rós" and "sigur ros" are the same. */
export function plainText(text: string): string {
  const known = plainTexts.get(text);
  if (known !== undefined) return known;
  if (plainTexts.size >= MAX_PLAIN_TEXTS) plainTexts.clear();
  const plain = toPlainText(text);
  plainTexts.set(text, plain);
  return plain;
}

function toPlainText(text: string): string {
  const plain = text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  // A title that is all punctuation ("( )") would otherwise equal every other one.
  return plain || text.trim();
}

/** An artist's name for sorting: "The Dialtones" goes under D. Also what stored photos are found by: see artistKey. */
export const sortName = (name: string): string => plainText(name).replace(/^(the|a|an) (?=.)/, "");

/** The same for every pressing of an album, whichever source it came from. */
export const albumKey = ({ artist, title }: { artist: string; title: string }): string => `${sortName(artist)}\n${plainText(title)}`;

export type AlbumOf = Pick<CollectionRecord | Album, "source" | "albumId" | "artist" | "title">;

/**
 * Whether two are the same album. A source's own IDs decide when both have
 * one: a band can have several albums with one name. Else the names do.
 */
export const sameAlbum = (a: AlbumOf, b: AlbumOf): boolean =>
  a.source === b.source && a.albumId !== null && b.albumId !== null ? a.albumId === b.albumId : albumKey(a) === albumKey(b);

/** Answers whether any of many records is the same album as another, like `sameAlbum` with each of them, but fast for thousands. */
export class AlbumIndex {
  /** Source and album ID. */
  private readonly ids = new Set<string>();
  /** By name, the sources whose ID an album has. Null: one without an ID. */
  private readonly names = new Map<string, Set<AlbumOf["source"] | null>>();

  constructor(albums: Iterable<AlbumOf>) {
    for (const album of albums) {
      const { source, albumId } = album;
      if (albumId !== null) this.ids.add(`${source} ${albumId}`);
      const name = albumKey(album);
      const sources = this.names.get(name) ?? new Set();
      this.names.set(name, sources.add(albumId === null ? null : source));
    }
  }

  has(album: AlbumOf): boolean {
    const { source, albumId } = album;
    if (albumId !== null && this.ids.has(`${source} ${albumId}`)) return true;
    const sources = this.names.get(albumKey(album));
    // With an ID from the same source on both sides, the name says nothing.
    return sources !== undefined && (albumId === null || [...sources].some((other) => other !== source));
  }
}

/** A catalog number without the spaces and dashes everyone writes differently. */
const compact = (text: string) => plainText(text).replaceAll(" ", "");

/** Records whose artist, title or label has every word, or whose catalog number contains the text. */
export function searchRecords(records: CollectionRecord[], query: string): CollectionRecord[] {
  const words = plainText(query).split(" ").filter(Boolean);
  if (words.length === 0) return [];
  const number = compact(query);
  return records.filter((record) => {
    const text = ` ${plainText(`${record.artist} ${record.title} ${record.label ?? ""}`)}`;
    if (words.every((word) => text.includes(` ${word}`))) return true;
    return number.length >= 3 && record.catalogNumber !== null && compact(record.catalogNumber).includes(number);
  });
}

/** Records with this barcode. */
export const recordsWithBarcode = (records: CollectionRecord[], barcode: string): CollectionRecord[] =>
  records.filter((record) => record.barcodes.some((own) => sameBarcode(own, barcode)));

export interface Ownership {
  /** Records of exactly a pressing that was found. */
  exact: CollectionRecord[];
  /** Other pressings of the same album. */
  others: CollectionRecord[];
}

/** What of a found album is in the collection. */
export function findOwned(records: CollectionRecord[], album: Album): Ownership {
  const exact: CollectionRecord[] = [];
  const others: CollectionRecord[] = [];
  for (const record of records) {
    if (album.pressings.some((p) => p.source === record.source && p.sourceId === record.sourceId)) exact.push(record);
    else if (sameAlbum(record, album)) others.push(record);
  }
  return { exact, others };
}
