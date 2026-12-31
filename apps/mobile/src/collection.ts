import { albumKey, type CollectionRecord, type CopyFields, plainText, type RecordPage, sameAlbum, sortName } from "@vinylkrate/shared";

export const sorts = { newest: "Newest first", artist: "Artist", title: "Title", year: "Year" } as const;
export type Sort = keyof typeof sorts;

export interface Filters {
  genres: string[];
  /** 1970 for the 70s. */
  decades: number[];
  crates: string[];
}
export const noFilters: Filters = { genres: [], decades: [], crates: [] };

export const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const decadeOf = (year: number) => Math.floor(year / 10) * 10;
/** When its newest copy was added. */
const addedAt = (record: CollectionRecord) => record.copies.at(-1)?.addedAt ?? "";

const byArtist = (a: CollectionRecord, b: CollectionRecord) =>
  compare(sortName(a.artist), sortName(b.artist)) || (a.year ?? 9999) - (b.year ?? 9999) || compare(sortName(a.title), sortName(b.title));

const orders: Record<Sort, (a: CollectionRecord, b: CollectionRecord) => number> = {
  newest: (a, b) => compare(addedAt(b), addedAt(a)) || b.id - a.id,
  artist: byArtist,
  title: (a, b) => compare(sortName(a.title), sortName(b.title)) || byArtist(a, b),
  // Records without a year come last.
  year: (a, b) => (a.year ?? 9999) - (b.year ?? 9999) || byArtist(a, b),
};

export const sortRecords = (records: CollectionRecord[], sort: Sort): CollectionRecord[] => [...records].sort(orders[sort]);

/** Records that fit one choice of every kind that has any. */
export const filterRecords = (records: CollectionRecord[], { genres, decades, crates }: Filters): CollectionRecord[] =>
  records.filter(
    (record) =>
      (genres.length === 0 || record.genres.some((genre) => genres.includes(genre))) &&
      (decades.length === 0 || (record.year !== null && decades.includes(decadeOf(record.year)))) &&
      (crates.length === 0 || record.copies.some(({ crate }) => crate !== null && crates.includes(crate))),
  );

/** What there is to filter by. Genres with the most records come first. */
export function choices(records: CollectionRecord[]): Filters {
  const genres = new Map<string, number>();
  for (const genre of records.flatMap((record) => record.genres)) genres.set(genre, (genres.get(genre) ?? 0) + 1);
  return {
    genres: [...genres].sort(([a, m], [b, n]) => n - m || compare(a, b)).map(([genre]) => genre),
    decades: [...new Set(records.flatMap(({ year }) => (year === null ? [] : [decadeOf(year)])))].sort((a, b) => a - b),
    crates: [...new Set(records.flatMap(({ copies }) => copies.flatMap(({ crate }) => (crate === null ? [] : [crate]))))].sort((a, b) =>
      compare(plainText(a), plainText(b)),
    ),
  };
}

/** "70s", "2010s". */
export const decadeName = (decade: number): string => (decade >= 1920 && decade < 2000 ? `${decade % 100}s` : `${decade}s`);

/** The letter a record is filed under, or # for anything that doesn't start with one. */
export function letterOf(record: CollectionRecord, sort: "artist" | "title"): string {
  const first = sortName(record[sort]).charAt(0).toUpperCase();
  return /\p{L}/u.test(first) ? first : "#";
}

/** Puts pressings of the same album together. */
export function byAlbum(records: CollectionRecord[]): CollectionRecord[][] {
  const albums: CollectionRecord[][] = [];
  /** Where in `albums` each ID and name is. Two of the same album share one of these, so only those need comparing. */
  const places = new Map<string, Set<number>>();
  for (const record of records) {
    const names = record.albumId === null ? [albumKey(record)] : [`${record.source} ${record.albumId}`, albumKey(record)];
    const keys = names.map((key) => places.get(key) ?? places.set(key, new Set()).get(key)!);
    const near = [...new Set(keys.flatMap((found) => [...found]))].sort((a, b) => a - b);
    // With all of them: one typed by hand can have the name of two albums.
    const place = near.find((i) => albums[i]!.every((other) => sameAlbum(other, record))) ?? albums.length;
    if (place === albums.length) albums.push([]);
    albums[place]!.push(record);
    for (const found of keys) found.add(place);
  }
  return albums;
}

/** A record's page as far as the list knows it, to show until the server has sent the rest. */
export const asPage = (record: CollectionRecord): RecordPage => ({ ...record, tracks: [], details: [], sourceUrl: null });

/** The records after deleting these copies: without the ones that have none left. */
export function withoutCopies(records: CollectionRecord[], ids: string[]): CollectionRecord[] {
  const gone = new Set(ids);
  return records.flatMap((record) => {
    const copies = record.copies.filter(({ id }) => !gone.has(id));
    if (copies.length === record.copies.length) return [record];
    return copies.length > 0 ? [{ ...record, copies }] : [];
  });
}

/** The record with other values for one of its copies, as the server will send it. */
export const withCopy = <T extends CollectionRecord>(record: T, id: string, fields: CopyFields): T => ({
  ...record,
  copies: record.copies.map((copy) => (copy.id === id ? { ...copy, ...fields } : copy)),
});
