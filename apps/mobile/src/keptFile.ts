import { File, Paths } from "expo-file-system";
import type { KeptText } from "./kept.ts";

const file = () => new File(Paths.document, "last-shown.json");

/** The app's own folder, which other apps can't read. */
export const keptFile: KeptText = {
  read: async () => (file().exists ? file().text() : null),
  write: (text) => file().writeSync(text),
  remove: () => {
    if (file().exists) file().delete();
  },
};
