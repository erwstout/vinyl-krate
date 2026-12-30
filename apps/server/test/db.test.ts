import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Backups } from "../src/backups.ts";
import { fromNewerVersion, openDatabase, runMigrations } from "../src/db/client.ts";
import { copies, releases, settings } from "../src/db/schema.ts";
import { migrationsDir, testDatabase } from "./helpers.ts";

let dir: string | undefined;
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = undefined;
});

/** Copies the real migrations and appends one more, as drizzle-kit would. */
function migrationsWith(folder: string, tag: string, statements: string[]): string {
  const out = join(folder, "migrations");
  cpSync(migrationsDir, out, { recursive: true });
  writeFileSync(join(out, `${tag}.sql`), statements.join("\n--> statement-breakpoint\n"));
  const journalFile = join(out, "meta", "_journal.json");
  const journal = JSON.parse(readFileSync(journalFile, "utf8")) as { entries: { when: number; idx: number; tag: string }[] };
  const last = journal.entries.at(-1)!;
  journal.entries.push({ ...last, idx: last.idx + 1, when: last.when + 1000, tag });
  writeFileSync(journalFile, JSON.stringify(journal));
  return out;
}

/** A database file with one setting in it. */
async function seeded() {
  dir = mkdtempSync(join(tmpdir(), "vinylkrate-"));
  const file = join(dir, "nested", "vinylkrate.db");
  const database = openDatabase(file);
  await runMigrations(database, migrationsDir);
  await database.db.insert(settings).values({ key: "theme", value: { scheme: "light" } });
  return { database, file, dir };
}

describe("migrations", () => {
  it("lists migrations in date order", () => {
    // Drizzle only runs migrations dated after the last one it ran. One merged with an
    // earlier date (from a branch that was open longer) would never reach existing databases:
    // delete it and run db:generate again.
    const journal = JSON.parse(readFileSync(join(migrationsDir, "meta", "_journal.json"), "utf8")) as { entries: { when: number }[] };
    const dates = journal.entries.map((entry) => entry.when);
    expect(dates.length).toBeGreaterThan(0);
    expect(dates).toEqual([...new Set(dates)].sort((a, b) => a - b));
  });

  it("is safe to migrate twice and keeps data on disk", async () => {
    const { database, file } = await seeded();
    database.close();
    const again = openDatabase(file);
    await runMigrations(again, migrationsDir);
    expect(await again.db.select().from(settings).get()).toMatchObject({ key: "theme", value: { scheme: "light" } });
    again.close();
  });

  it("notices a database that a newer version upgraded", async () => {
    const { database } = await seeded();
    expect(fromNewerVersion(database, migrationsDir)).toBe(false);
    database.sqlite.prepare("INSERT INTO __drizzle_migrations (hash, created_at) VALUES ('next', ?)").run(Date.UTC(2100, 0, 1));
    expect(fromNewerVersion(database, migrationsDir)).toBe(true);
    database.close();
  });

  it("backs up the old database before upgrading it, and only then", async () => {
    const { database, file, dir } = await seeded();
    const backups = new Backups(file, join(dir, "backups"));
    const before = vi.fn(async (applied: number) => {
      await backups.runBeforeUpgrade("9.9.9", applied);
    });
    await runMigrations(database, migrationsDir, before); // nothing pending
    expect(before).not.toHaveBeenCalled();
    const applied = Number(database.sqlite.prepare("SELECT count(*) AS n FROM __drizzle_migrations").get()?.n);
    await runMigrations(database, migrationsWith(dir, "9999_extra", ["DROP TABLE `settings`;"]), before);
    expect(before).toHaveBeenCalledTimes(1);
    database.close();

    const copy = openDatabase(join(dir, "backups", `vinylkrate-before-9.9.9-db${applied}.db`));
    expect(await copy.db.select().from(settings)).toHaveLength(1);
    copy.close();
  });

  describe("that rebuild a table", () => {
    /** What drizzle-kit writes for a change SQLite can't make in place, for a database with one record in it. */
    async function rebuild(keep: string) {
      const { database, dir } = await seeded();
      const { db, sqlite } = database;
      await db.insert(releases).values({ source: "manual", title: "Night Ferry", artist: "Marla Quist", genres: [], barcodes: [], tracks: [], details: [] });
      await db.insert(copies).values({ id: "1", releaseId: 1 });
      const create = String(sqlite.prepare("SELECT sql FROM sqlite_master WHERE name = 'releases'").get()?.sql);
      const folder = migrationsWith(dir, "9999_rebuild", [
        create.replace("`releases`", "`__new_releases`"),
        `INSERT INTO __new_releases SELECT * FROM releases WHERE ${keep};`,
        "DROP TABLE releases;",
        "ALTER TABLE __new_releases RENAME TO releases;",
      ]);
      return { ...database, migrate: () => runMigrations(database, folder) };
    }

    it("keep the copies that belong to its rows", async () => {
      const { db, sqlite, close, migrate } = await rebuild("true");
      await migrate();
      expect(await db.select().from(copies)).toHaveLength(1);
      expect(sqlite.prepare("PRAGMA foreign_keys").get()).toEqual({ foreign_keys: 1 });
      close();
    });

    it("change nothing when a copy would lose its record", async () => {
      const { db, close, migrate } = await rebuild("false");
      await expect(migrate()).rejects.toThrow("broken foreign key");
      expect(await db.select().from(releases)).toHaveLength(1);
      expect(await db.select().from(copies)).toHaveLength(1);
      close();
    });
  });

  it("changes nothing when the backup fails", async () => {
    const { database, dir } = await seeded();
    const folder = migrationsWith(dir, "9999_extra", ["DROP TABLE `settings`;"]);
    await expect(runMigrations(database, folder, () => Promise.reject(new Error("disk full")))).rejects.toThrow("disk full");
    expect(await database.db.select().from(settings)).toHaveLength(1);
    database.close();
  });
});

describe("backups", () => {
  it("writes one complete copy a day and keeps the newest", async () => {
    const { database, file, dir } = await seeded();
    const backups = new Backups(file, join(dir, "backups"), 2);
    for (const day of [1, 2, 3]) await backups.run(new Date(2026, 11, day));
    expect(backups.list().map((b) => b.name)).toEqual(["vinylkrate-2026-12-03.db", "vinylkrate-2026-12-02.db"]);
    database.close();
    const copy = openDatabase(join(dir, "backups", "vinylkrate-2026-12-03.db"));
    expect(await copy.db.select().from(settings)).toHaveLength(1);
    copy.close();
  });
});

describe("transactions", () => {
  const tick = () => new Promise((r) => setTimeout(r, 5));
  const keys = async (db: Awaited<ReturnType<typeof testDatabase>>["db"]) => (await db.select().from(settings)).map((s) => s.key);

  it("returns undefined from .get() when no row matches", async () => {
    const { db } = await testDatabase();
    expect(await db.select().from(settings).where(eq(settings.key, "nope")).get()).toBeUndefined();
  });

  it("keeps outside queries out of an open transaction", async () => {
    const { db } = await testDatabase();
    const tx = db.transaction(async (t) => {
      await t.insert(settings).values({ key: "inside", value: 1 });
      await tick();
      throw new Error("abort");
    });
    // Starts while the transaction is open; must not be rolled back with it.
    const outside = (async () => {
      await tick();
      await db.insert(settings).values({ key: "outside", value: 1 });
    })();
    await expect(tx).rejects.toThrow("abort");
    await outside;
    expect(await keys(db)).toEqual(["outside"]);
  });

  it("refuses one inside another instead of waiting for itself", async () => {
    const { db } = await testDatabase();
    await expect(db.transaction(() => db.transaction(async () => {}))).rejects.toThrow("open already");
    await db.insert(settings).values({ key: "after", value: 1 });
    expect(await keys(db)).toEqual(["after"]);
  });

  it("makes a batch all or nothing", async () => {
    const { db } = await testDatabase();
    const add = (key: string) => db.insert(settings).values({ key, value: 1 });
    await expect(db.batch([add("a"), add("a")])).rejects.toThrow();
    expect(await keys(db)).toEqual([]);
  });
});
