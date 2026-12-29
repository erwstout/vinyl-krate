import { type Album, sameAlbum, sortName, type Want } from "@vinylkrate/shared";
import { compare } from "./collection.ts";
import { known, roundPrice, withOriginal } from "./format.ts";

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

/** "Any pressing, up to 30". A note can say more about which one, so with one there is no "any". */
export function lookingFor(want: Want): string {
  const which = want.anyPressing ? want.notes === null && "Any pressing" : pressingFacts(want) || "This pressing only";
  const facts = known(which || null, want.maxCents === null ? null : `up to ${roundPrice(want.maxCents)}`);
  return want.anyPressing ? facts : withOriginal(facts, want);
}

/** The want for this album, if it is on the wantlist. */
export const wantFor = (album: Album, wants: Want[]): Want | undefined => wants.find((want) => sameAlbum(want, album));

/** The want as something a lookup found, to pick the pressing that was bought. */
export const toAlbum = (want: Want): Album => ({ source: want.source, albumId: want.albumId, title: want.title, artist: want.artist, pressings: [want] });
