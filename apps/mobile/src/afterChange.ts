import type { QueryClient } from "@tanstack/react-query";

/** What a change to the collection or the wantlist can affect: what is added to the one can leave the other. */
const LISTS = ["records", "wants", "artist-photos"];

/** Loads the lists again after a change. `show` first puts the change in what is loaded already. */
export async function afterChange(queries: QueryClient, show?: () => void): Promise<void> {
  // An answer that is still on its way is from before the change. The very first one would otherwise count as new.
  await Promise.all(LISTS.map((key) => queries.cancelQueries({ queryKey: [key] })));
  show?.();
  for (const key of LISTS) void queries.invalidateQueries({ queryKey: [key] });
}
