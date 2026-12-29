import { type CollectionRecord, localIsoDate, type Track } from "@vinylkrate/shared";

/** "1 record", "2 records". */
export const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** "1974 and 2014", "1, 2 and 3". */
export const listed = (parts: string[]): string => (parts.length < 2 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`);

/** Joins what is known with commas: "1974, Fathom FTH-1021". */
export const known = (...parts: (string | number | null | undefined)[]): string =>
  parts.filter((part) => part !== null && part !== undefined && part !== "").join(", ");

type Years = Pick<CollectionRecord, "year" | "originalYear">;

/** Whether the album first came out before this pressing. */
export const isRepressing = ({ year, originalYear }: Years): boolean => originalYear !== null && (year === null || originalYear < year);

/** Adds when the album first came out to the facts of a repressing: "2014, UK · originally 1974". */
export const withOriginal = (facts: string, years: Years): string =>
  isRepressing(years) ? [facts, `originally ${years.originalYear}`].filter(Boolean).join(" · ") : facts;

/** When the album first came out, as far as is known. Unknown is after everything else. */
export const releaseYear = ({ year, originalYear }: Years): number => Math.min(year ?? 9999, originalYear ?? 9999);

/** "Fathom FTH-1021". */
export const labelAndNumber = ({ label, catalogNumber }: Pick<CollectionRecord, "label" | "catalogNumber">): string =>
  [label, catalogNumber].filter(Boolean).join(" ");

/** "38.00" for 3800. */
export const formatPrice = (cents: number | null): string => (cents === null ? "" : (cents / 100).toFixed(2));

/** "38" for 3800, "24.50" for 2450. */
export const roundPrice = (cents: number): string => formatPrice(cents).replace(/\.00$/, "");

/** Hundredths from "38", "38.5" or "1.234,50". Null for an empty text, undefined when it isn't a price. */
export function parsePrice(text: string): number | null | undefined {
  const plain = text.replace(/\s/g, "");
  if (plain === "") return null;
  const match = /^(\d+|[1-9]\d{0,2}(?:[.,]\d{3})+)(?:[.,](\d{1,2}))?$/.exec(plain);
  if (!match) return undefined;
  return Number(match[1]!.replace(/[.,]/g, "")) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}

/** A YYYY-MM-DD date as a moment on that day here, and back. */
export const toDate = (iso: string): Date => new Date(`${iso}T12:00:00`);
export const toIso = localIsoDate;
export const formatDate = (iso: string): string => toDate(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

/** How long the tracks take together, in minutes. Null when any length is missing. */
export function playingTime(tracks: Track[]): number | null {
  let seconds = 0;
  for (const { position, duration } of tracks) {
    // A heading.
    if (!position && !duration) continue;
    if (!/^\d+(:\d{2}){1,2}$/.test(duration)) return null;
    seconds += duration.split(":").reduce((total, part) => total * 60 + Number(part), 0);
  }
  return seconds > 0 ? Math.round(seconds / 60) : null;
}

/** Tracks by side: A1 and A2 are on side A. Without a letter in front there are no sides. */
export function bySide(tracks: Track[]): { side: string | null; tracks: Track[] }[] {
  const sides: { side: string | null; tracks: Track[] }[] = [];
  for (const [i, track] of tracks.entries()) {
    // A heading goes with the track under it.
    const position = track.position || tracks.slice(i).find((t) => t.position)?.position || "";
    const side = /^([A-Z]{1,2})(?=\d|\.|$)/.exec(position)?.[1] ?? null;
    const last = sides.at(-1);
    if (last && (last.side === side || !position)) last.tracks.push(track);
    else sides.push({ side, tracks: [track] });
  }
  return sides;
}
