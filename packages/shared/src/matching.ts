import { sameBarcode } from "./barcodes.ts";
import type { Album } from "./lookups.ts";
import type { CollectionRecord } from "./records.ts";

/** Text for comparing: no case, accents or punctuation. "Sigur Rós" and "sigur ros" are the same. */
export function plainText(text: string): string {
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

/** An artist's name for sorting: "The Dialtones" goes under D. */
export const sortName = (name: string): string => plainText(name).replace(/^(the|a|an) (?=.)/, "");

/** The same for every pressing of an album, whichever source it came from. */
export const albumKey = ({ artist, title }: { artist: string; title: string }): string => `${sortName(artist)}\n${plainText(title)}`;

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
  const key = albumKey(album);
  const exact: CollectionRecord[] = [];
  const others: CollectionRecord[] = [];
  for (const record of records) {
    if (album.pressings.some((p) => p.source === record.source && p.sourceId === record.sourceId)) exact.push(record);
    else if ((album.albumId !== null && record.source === album.source && record.albumId === album.albumId) || albumKey(record) === key) others.push(record);
  }
  return { exact, others };
}
