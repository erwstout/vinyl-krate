import { type Album, type CollectionRecord, findOwned } from "@vinylkrate/shared";
import { count, known, labelAndNumber } from "./format.ts";

/** What someone picked or scanned, to see whether it is in the collection. */
export type Checked =
  /** Found by a lookup. Only a scan can say which pressing it is. */
  | { album: Album; scanned: boolean }
  /** Found in the collection itself. */
  | { recordIds: number[] };

export interface Verdict {
  headline: string;
  /** What to say under the cover. */
  text: string;
  title: string;
  artist: string;
  /** Records of it in the collection, the best match first. Empty: not owned. */
  owned: CollectionRecord[];
}

export function verdictOn(checked: Checked, records: CollectionRecord[]): Verdict | null {
  if ("recordIds" in checked) {
    const owned = records.filter(({ id }) => checked.recordIds.includes(id));
    const [first] = owned;
    // Null once deleted.
    return first ? { headline: "You own this", text: whatYouHave(owned), title: first.title, artist: first.artist, owned } : null;
  }
  const { album, scanned } = checked;
  const { title, artist, pressings } = album;
  const { exact, others } = findOwned(records, album);
  const owned = [...exact, ...others];
  if (owned.length === 0) {
    const years = pressings.flatMap(({ year }) => year ?? []);
    const facts =
      pressings.length === 1
        ? known(pressings[0]!.year, labelAndNumber(pressings[0]!))
        : known(years.length > 0 ? Math.min(...years) : null, pressings[0]!.label);
    const text = [facts, pressings.length > 1 ? `${count(pressings.length, "pressing")} found` : null].filter(Boolean).map((s) => `${s}.`);
    return { headline: "Not yours yet", text: text.join(" "), title, artist, owned };
  }
  const another = scanned && exact.length === 0;
  return {
    headline: another ? "You own another pressing" : "You own this",
    text: `${another ? "Not this one. " : ""}${whatYouHave(owned)}`,
    title,
    artist,
    owned,
  };
}

/** "You have the 1974 UK pressing in VG+ (Living room), and the 2014 pressing." */
export function whatYouHave(records: CollectionRecord[]): string {
  const each = records.map(({ year, country, copies }) => {
    const name = ["the", year, country, "pressing"].filter(Boolean).join(" ");
    const grades = copies.flatMap(({ recordCondition }) => recordCondition ?? []);
    const crates = [...new Set(copies.flatMap(({ crate }) => crate ?? []))];
    return [
      copies.length > 1 ? `${count(copies.length, "copy", "copies")} of ${name}` : name,
      grades.length > 0 ? `in ${grades.join(" and ")}` : null,
      crates.length > 0 ? `(${crates.join(", ")})` : null,
    ]
      .filter(Boolean)
      .join(" ");
  });
  return `You have ${each.join(", and ")}.`;
}
