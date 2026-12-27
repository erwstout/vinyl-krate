import { z } from "@vinylkrate/shared";
import { ConnectionError } from "./platform.ts";
import { type Command, CommandError } from "./socket.ts";

/** The way to VinylKrate's server through Home Assistant. */
export interface Ingress {
  /** Path on Home Assistant's address, ending in a slash. */
  path: string;
  /** Goes along with every request as a cookie. Works for 15 minutes after its last use. */
  session: string;
}

/**
 * Names Home Assistant gives the app: a hash of the repository's address (the
 * first 8 characters of its SHA-1), then the slug from the app's config.yaml.
 */
export const APP_NAMES = [
  "84edfa15_vinylkrate", // https://github.com/erwstout/vinyl-krate
  "50e399f6_vinylkrate", // https://github.com/erwstout/vinyl-krate.git
  "local_vinylkrate", // copied into Home Assistant's own apps folder
];

const infoSchema = z.object({ state: z.string(), ingress_url: z.string().startsWith("/").nullish() });
const sessionSchema = z.object({ session: z.string().regex(/^[\w-]+$/) });
const panelsSchema = z.record(z.string(), z.unknown());

const isOurs = (name: string) => name.endsWith("_vinylkrate");

/**
 * Finds the app and gets an ingress session for it. These are the commands Home
 * Assistant's own web page uses. They are not in its developer docs, so this is
 * the file to look at when a Home Assistant release breaks the connection.
 */
export async function openIngress(command: Command): Promise<Ingress> {
  for (const slug of await candidates(command)) {
    try {
      const info = await command({ type: "supervisor/ingress/info", slug }, infoSchema);
      if (info.state !== "started" || !info.ingress_url) {
        throw new ConnectionError("stopped", "VinylKrate isn't running. Start it in Home Assistant under Settings, Apps.");
      }
      const { session } = await command({ type: "supervisor/ingress/session", slug }, sessionSchema);
      return { path: info.ingress_url, session };
    } catch (err) {
      if (!(err instanceof CommandError)) throw err;
      if (err.code === "unknown_command") {
        throw new ConnectionError("outdated", "VinylKrate needs Home Assistant OS with version 2026.11 or newer.");
      }
      // Not installed under this name, or not for this person: try the next one.
    }
  }
  throw new ConnectionError("not-found", "VinylKrate isn't installed in this Home Assistant, or you don't have access to it.");
}

/** The sidebar knows the exact name, but only lists the app if "Show in sidebar" is on. */
async function candidates(command: Command): Promise<string[]> {
  const panels = await command({ type: "get_panels" }, panelsSchema);
  return [...new Set([...Object.keys(panels).filter(isOurs), ...APP_NAMES])];
}
