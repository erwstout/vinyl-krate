import type { QueryClient } from "@tanstack/react-query";
import { artistPhotosSchema, recordsSchema, wantsSchema, z } from "@vinylkrate/shared";
import { parseJson } from "./homeAssistant/platform.ts";
import { SECOND } from "./time.ts";

/** One text on the phone that stays when the app closes. */
export interface KeptText {
  read: () => Promise<string | null>;
  write: (text: string) => void;
  remove: () => void;
}

/** What the tabs show, by query key. The server's answers fit these too. */
const listsSchema = z.object({
  records: recordsSchema.optional().catch(undefined),
  wants: wantsSchema.optional().catch(undefined),
  "artist-photos": artistPhotosSchema.optional().catch(undefined),
});
type Lists = z.infer<typeof listsSchema>;
const NAMES = ["records", "wants", "artist-photos"] as const satisfies (keyof Lists)[];

const keptSchema = z.object({
  /** The Home Assistant it is from. */
  address: z.string(),
  /** The way to the server there, which the pictures on the phone are stored under. */
  path: z.string().nullable(),
  lists: listsSchema,
});
export type Kept = z.infer<typeof keptSchema>;

/** What was on screen the last time, or null when there is nothing of this Home Assistant, or nothing readable. */
export async function readKept(text: KeptText, address: string): Promise<Kept | null> {
  const kept = keptSchema.safeParse(parseJson((await text.read().catch(() => null)) ?? "")).data;
  return kept?.address === address ? kept : null;
}

/** Shows the lists of the last time. They count as old, so whatever shows them loads them again right away. */
export function showKept(queries: QueryClient, { lists }: Kept): void {
  for (const name of NAMES) {
    // Not `setQueryData`: a tab that isn't open yet would lose its list after five minutes.
    const query = queries.getQueryCache().build(queries, { queryKey: [name], gcTime: Number.POSITIVE_INFINITY });
    if (lists[name]) query.setData(lists[name], { updatedAt: KEPT_AT, manual: true });
  }
}

/** The age of a list that is from the last time. */
const KEPT_AT = 0;

/** Whether a list is still the one from the last time. Fine to look at, but not to say that something isn't in it, or to start a form from. */
export const isKept = ({ dataUpdatedAt }: { dataUpdatedAt: number }): boolean => dataUpdatedAt === KEPT_AT;

/** Keeps the lists each time the server sent other ones. Returns what ends it. */
export function keepLists(queries: QueryClient, text: KeptText, about: () => Omit<Kept, "lists">, wait = 2 * SECOND): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const read = (): Lists => Object.fromEntries(NAMES.map((name) => [name, queries.getQueryData([name])]));
  let last = read();
  const write = () => {
    timer = undefined;
    const lists = read();
    // Loading the same again leaves the very same lists.
    if (NAMES.every((name) => lists[name] === last[name])) return;
    try {
      text.write(JSON.stringify({ ...about(), lists } satisfies Kept));
      last = lists;
    } catch {
      // A full phone. The next start waits for the server, as it would without this.
    }
  };
  const stop = queries.getQueryCache().subscribe((event) => {
    if (event.type !== "updated" || event.action.type !== "success") return;
    const [name, ...more] = event.query.queryKey;
    // They come one after another, so one write is enough.
    if (more.length === 0 && NAMES.some((one) => one === name)) timer ??= setTimeout(write, wait);
  });
  return () => {
    stop();
    clearTimeout(timer);
  };
}
