import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { Backups } from "./backups.ts";
import { type Config, loadConfig } from "./config.ts";
import { CoverFinder } from "./covers.ts";
import { ensureWritableDataDir, restrictSecretFiles } from "./data-dir.ts";
import { DetailsFinder } from "./details.ts";
import { DiscogsImporter } from "./discogsImport.ts";
import { fromNewerVersion, openDatabase, runMigrations } from "./db/client.ts";
import { errorMessage } from "./errors.ts";
import { log } from "./log.ts";
import { Lookups } from "./lookups.ts";
import { PhotoFinder } from "./photos.ts";
import { PictureStore } from "./pictures.ts";
import { Wikimedia } from "./sources/wikimedia.ts";
import { version } from "./version.ts";
import { YearFinder } from "./years.ts";

// Files VinylKrate makes are for its own user only: the database will hold API tokens.
process.umask(0o077);
let config: Config;
try {
  config = loadConfig();
  ensureWritableDataDir(config.dataDir);
} catch (err) {
  log.fatal(errorMessage(err));
  process.exit(1);
}
for (const file of restrictSecretFiles(config.dbFile, config.backupsDir)) log.warn(`Couldn't make ${file} private (owner-only)`);
const database = openDatabase(config.dbFile);
const backups = new Backups(config.dbFile, config.backupsDir);
await runMigrations(database, config.migrationsDir, async (applied) => {
  // However the new version got here, leave a way back.
  try {
    const b = await backups.runBeforeUpgrade(version, applied);
    log.info(`Backup before upgrading the database written: ${b.name}`);
  } catch (err) {
    log.fatal(
      `Couldn't back up the database before upgrading it, so VinylKrate stopped and your collection is unchanged. Check that ${config.backupsDir} is writable and the disk has free space, then start VinylKrate again. Until then, the version you had before still works. (${errorMessage(err)})`,
    );
    process.exit(1);
  }
});
if (fromNewerVersion(database, config.migrationsDir)) {
  log.warn(`A newer version of VinylKrate upgraded this database, and ${version} may not work right with it. Update VinylKrate, or restore a backup.`);
}
backups.start();

const lookups = new Lookups(database.db);
const covers = new PictureStore(config.coversDir);
const coverFinder = new CoverFinder({ db: database.db, store: covers, musicBrainz: lookups.musicBrainz });
coverFinder.start();
const photos = new PhotoFinder({ db: database.db, store: new PictureStore(config.photosDir), musicBrainz: lookups.musicBrainz, wikimedia: new Wikimedia() });
photos.start();
const years = new YearFinder({ db: database.db, lookups });
years.start();
/** What a new record still needs. */
const findTheRest = () => {
  void years.run();
  void coverFinder.run();
  void photos.run();
};
const detailsFinder = new DetailsFinder({ db: database.db, lookups, onFound: findTheRest });
detailsFinder.start();
const importer = new DiscogsImporter({
  db: database.db,
  lookups,
  onAdded: () => {
    void detailsFinder.run();
    findTheRest();
  },
});

const app = createApp({
  database,
  lookups,
  covers,
  photos,
  importer,
  onRecordAdded: findTheRest,
  onTokenSaved: () => {
    void detailsFinder.run();
    void years.run();
  },
  assetsDir: config.assetsDir,
  homeAssistant: config.homeAssistant,
});
const server = serve({ fetch: app.fetch, port: config.port, hostname: config.host }, (info) => {
  log.info(`VinylKrate ${version} listening on http://${info.address}:${info.port} (data: ${config.dataDir})`);
  if (!config.homeAssistant) log.warn("Not running in Home Assistant, so only this machine can reach VinylKrate, without a login.");
});

let shuttingDown = false;
function shutdown(signal: string) {
  // A second signal must not cut off requests the first is waiting for.
  if (shuttingDown) return;
  shuttingDown = true;
  log.info(`${signal} received, shutting down`);
  backups.stop();
  coverFinder.stop();
  photos.stop();
  years.stop();
  detailsFinder.stop();
  server.close(() => {
    database.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
