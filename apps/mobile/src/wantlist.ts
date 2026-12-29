import { type Album, sameAlbum, sortName, type Want } from "@vinylkrate/shared";
import { compare } from "./collection.ts";
import { known, labelAndNumber, shortPrice, withOriginal } from "./format.ts";

export const wantSorts = { store: "Like a store: genre, then artist", artist: "Artist", newest: "Newest first" } as const;
export type WantSort = keyof typeof wantSorts;

/** Wants under a heading. Null: they need none. */
export interface Shelf {
  genre: string | null;
  data: Want[];
}

/** For records whose source names no genre. */
const NO_GENRE = "Other";

const byArtist = (a: Want, b: Want) => compare(sortName(a.artist), sortName(b.artist)) || compare(sortName(a.title), sortName(b.title));

/** Puts the wantlist, given newest first, in order. A store shelves a record under one genre: its first. */
export function shelve(wants: Want[], sort: WantSort): Shelf[] {
  if (sort === "newest") return [{ genre: null, data: wants }];
  const sorted = [...wants].sort(byArtist);
  if (sort === "artist") return [{ genre: null, data: sorted }];
  const genreOf = ({ genres }: Want) => genres[0] ?? NO_GENRE;
  return [...Map.groupBy(sorted, genreOf)]
    .map(([genre, data]) => ({ genre, data }))
    .sort((a, b) => Number(a.genre === NO_GENRE) - Number(b.genre === NO_GENRE) || compare(a.genre, b.genre));
}

/** "2017, FR, LP, Pink": what to look for on the sleeve. */
export const pressingFacts = ({ year, country, format }: Pick<Want, "year" | "country" | "format">): string => known(year, country, format);

/**
 * What to look for, a line each: "Any pressing, up to 30", or the pressing and
 * then the price. A note can say more about which one, so with one there is no
 * "any".
 */
export function lookingFor(want: Want): string[] {
  const limit = want.maxCents === null ? null : `up to ${shortPrice(want.maxCents)}`;
  const upTo = limit === null ? [] : [`U${limit.slice(1)}`];
  if (!want.anyPressing) return [withOriginal(pressingFacts(want), want) || "One pressing", ...upTo, ...(want.notes === null ? [] : [want.notes])];
  return want.notes === null ? [known("Any pressing", limit)] : [...upTo, want.notes];
}

export interface WantStatus {
  /** For the result screen. */
  text: string;
  /** False: what was found isn't what they are looking for, so it can be wanted too. */
  listed: boolean;
}

/**
 * What the wantlist says about a found album. Only a scan can tell one pressing
 * from another. The server takes wants off the list by the same rule.
 */
export function wantStatus({ album, scanned }: { album: Album; scanned: boolean }, wants: Want[]): WantStatus {
  const same = wants.filter((want) => sameAlbum(want, album));
  if (same.some((want) => want.anyPressing)) return { text: "It’s on your wantlist.", listed: true };
  const [first] = same;
  if (!first) return { text: "It isn’t on your wantlist.", listed: false };
  const isFound = (want: Want) => album.pressings.some(({ source, sourceId }) => source === want.source && sourceId === want.sourceId);
  const found = same.find(isFound);
  if (scanned && found && album.pressings.length === 1) return { text: "This is the pressing on your wantlist.", listed: true };
  if (scanned && !found) return { text: `The one on your wantlist is another pressing: ${describe(first)}.`, listed: false };
  return { text: `On your wantlist is one pressing: ${describe(found ?? first)}.`, listed: true };
}

const describe = (want: Want): string => known(pressingFacts(want), labelAndNumber(want)) || "nothing more is known about it";

/** The want as something a lookup found, to pick the pressing that was bought. */
export const toAlbum = (want: Want): Album => ({ source: want.source, albumId: want.albumId, title: want.title, artist: want.artist, pressings: [want] });
