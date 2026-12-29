import { resolve } from "node:path";

export interface Config {
  port: number;
  /** Where to listen. Only this machine, unless Home Assistant is in front: VinylKrate has no login of its own. */
  host: string;
  dataDir: string;
  dbFile: string;
  backupsDir: string;
  coversDir: string;
  photosDir: string;
  migrationsDir: string;
  /** The page Home Assistant shows and the test cover. */
  assetsDir: string;
  /** VINYLKRATE_HOME_ASSISTANT=1: running as a Home Assistant app, which says who is calling. */
  homeAssistant: boolean;
}

/** A variable's text, or undefined when it is blank: `VINYLKRATE_DATA_DIR=` in a compose file means "not set". */
const text = (v: string | undefined) => v?.trim() || undefined;

const flag = (v: string | undefined) => v === "1" || v?.toLowerCase() === "true";

/** Reads config from env vars. Paths default to the Docker layout. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env, baseDir = import.meta.dirname): Config {
  const port = Number(text(env.PORT) ?? 8099);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`PORT must be a port number, got "${env.PORT}"`);
  }
  const homeAssistant = flag(env.VINYLKRATE_HOME_ASSISTANT);
  const dataDir = resolve(text(env.VINYLKRATE_DATA_DIR) ?? "/data");
  return {
    port,
    host: homeAssistant ? "0.0.0.0" : "127.0.0.1",
    dataDir,
    dbFile: resolve(dataDir, "vinylkrate.db"),
    backupsDir: resolve(dataDir, "backups"),
    coversDir: resolve(dataDir, "covers"),
    photosDir: resolve(dataDir, "photos"),
    migrationsDir: resolve(baseDir, "../drizzle"),
    assetsDir: resolve(baseDir, "../assets"),
    homeAssistant,
  };
}
