import type { Pressing } from "@vinylkrate/shared";
import type { Chosen } from "./Checking.tsx";
import { known } from "./format.ts";

/** A pressing on its way into the collection. */
export const choosePressing = ({ source, sourceId, title, artist, year, catalogNumber, cover, thumb }: Pressing): Chosen => ({
  release: { source, sourceId },
  title,
  artist,
  facts: known(year, catalogNumber),
  cover: cover ?? thumb,
});
