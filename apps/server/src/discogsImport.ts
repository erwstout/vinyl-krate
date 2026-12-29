import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import {
  type AddImport,
  AlbumIndex,
  type Condition,
  type CopyFields,
  type DiscogsImport,
  emptyCopy,
  type Imported,
  type ImportChoice,
  MAX_CRATE,
  MAX_NOTES,
} from "@vinylkrate/shared";
import { eq } from "drizzle-orm";
import type { Conn, Db } from "./db/client.ts";
import { copies, releases } from "./db/schema.ts";
import { AppError, errorMessage } from "./errors.ts";
import { log } from "./log.ts";
import type { Lookups } from "./lookups.ts";
import { getSetting, setSetting } from "./settings.ts";
import { SourceError } from "./sources/client.ts";
import type { CollectionItem, CollectionNames, Discogs } from "./sources/discogs.ts";
import { dropFoundWants } from "./foundWants.ts";

/** How often a page is asked for before giving up. */
const ATTEMPTS = 4;
/** Discogs counts calls per minute, so four tries this far apart outlast a busy one. */
const RETRY_WAIT_MS = 20_000;
/** How often to begin again when the collection changes while it is read. */
const RESTARTS = 2;
/** Two rows of nine on the phone. */
const THUMBS = 18;

/** Everything read from Discogs, before any of it is added. */
interface Reading {
  id: string;
  read: number;
  total: number | null;
  items: Map<number, CollectionItem>;
  names: CollectionNames | null;
  done: boolean;
  problem: string | null;
  /** How many were added from it. */
  added: number;
}

export interface DiscogsImporterOptions {
  db: Db;
  lookups: Lookups;
  /** Called when records were added: they still need their details and covers. */
  onAdded?: () => void;
  /** Tests pass 0. */
  retryWaitMs?: number;
}

/**
 * Copies the owner's Discogs collection into VinylKrate, once and only when
 * asked. It reads from Discogs in the background, since a large collection
 * takes longer than one request may, then waits for a yes. Nothing is ever
 * written to Discogs, and nothing here changes when something there does.
 */
export class DiscogsImporter {
  private readonly options: DiscogsImporterOptions;
  private reading: Reading | null = null;

  constructor(options: DiscogsImporterOptions) {
    this.options = options;
  }

  /** Starts reading the collection, or joins in when that is going on already. */
  async start(): Promise<DiscogsImport> {
    const { discogs, username } = await this.options.lookups.ownDiscogs();
    if (!this.reading || this.reading.done) {
      const reading: Reading = { id: randomUUID(), read: 0, total: null, items: new Map(), names: null, done: false, problem: null, added: 0 };
      this.reading = reading;
      void this.readAll(reading, discogs, username)
        .catch((err: unknown) => {
          log.warn(`Reading the Discogs collection failed: ${errorMessage(err)}`);
          reading.problem = err instanceof AppError ? err.message : "Something went wrong on the server";
        })
        .finally(() => {
          reading.done = true;
        });
    }
    return this.state();
  }

  /** Drops what was read, for when the token changes. */
  forget(): void {
    this.reading = null;
  }

  async state(): Promise<DiscogsImport> {
    const { reading } = this;
    if (!reading) return { status: "failed", problem: "The import was interrupted. Start it again." };
    if (reading.problem !== null) return { status: "failed", problem: reading.problem };
    if (!reading.done) return { status: "reading", read: reading.read, total: reading.total };
    const items = [...reading.items.values()];
    const { ready, choices, here } = sortOut(items, await loadHere(this.options.db));
    const total = Math.max(reading.total ?? 0, items.length);
    return {
      status: "ready",
      id: reading.id,
      total,
      ready: ready.length,
      here: here.length,
      choices: choices.map(({ item, reason }) => toChoice(item, reason)),
      unreadable: total - items.length,
      thumbs: ready.flatMap(({ thumb }) => thumb ?? []).slice(0, THUMBS),
    };
  }

  /**
   * Adds what is ready in the reading with this ID, and its choices with these
   * IDs. Doing it again adds nothing twice, so the phone can repeat it after a
   * lost answer.
   */
  async add({ id, chosen }: AddImport): Promise<Imported> {
    const { reading } = this;
    const names = reading?.names;
    // Half a collection isn't offered, so it can't be added either.
    if (reading?.id !== id || !reading.done || reading.problem !== null || !names) throw new AppError("This list is out of date. Open the import again.", 409);
    const added = await this.options.db.transaction(async (tx) => {
      const here = await loadHere(tx);
      // Sorted out again: someone may have added a record since the phone showed the list.
      const sorted = sortOut([...reading.items.values()], here);
      const wanted = new Set(chosen);
      const adding = [...sorted.ready, ...sorted.choices.flatMap(({ item }) => (wanted.has(item.instanceId) ? [item] : []))];
      // Oldest first, so IDs follow the order they were added in. Without a date it is added now.
      adding.sort((a, b) => (a.addedAt ?? "9999").localeCompare(b.addedAt ?? "9999"));
      // Not only the ones in the collection: the wantlist's are here too.
      const known = await tx.select({ id: releases.id, sourceId: releases.sourceId }).from(releases).where(eq(releases.source, "discogs"));
      const ids = new Map(known.map(({ id, sourceId }) => [sourceId, id]));
      const releaseIds = new Set<number>();
      for (const item of adding) {
        const { sourceId } = item.release;
        let releaseId = ids.get(sourceId);
        if (releaseId === undefined) {
          const [row] = await tx
            .insert(releases)
            .values({ ...item.release, detailsPending: true })
            .returning({ id: releases.id });
          releaseId = row!.id;
          ids.set(sourceId, releaseId);
        }
        releaseIds.add(releaseId);
        await tx.insert(copies).values({
          ...copyFieldsFrom(item, names),
          id: randomUUID(),
          releaseId,
          discogsInstanceId: item.instanceId,
          // Undefined: now.
          addedAt: item.addedAt ?? undefined,
        });
      }
      await dropFoundWants(tx, [...releaseIds]);
      for (const { instanceId } of [...adding, ...sorted.here]) here.dealtWith.add(instanceId);
      await setSetting(tx, "discogsImported", [...here.dealtWith]);
      return adding.length;
    });
    reading.added += added;
    if (added > 0) this.options.onAdded?.();
    return { added: reading.added };
  }

  private async readAll(reading: Reading, discogs: Discogs, username: string): Promise<void> {
    let restarts = 0;
    for (let page = 1, pages = 1; page <= pages; page++) {
      // The token was changed.
      if (this.reading !== reading) return;
      const answer = await this.patiently(() => discogs.collectionPage(username, page));
      pages = answer.pages;
      if (reading.total !== null && reading.total !== answer.total && restarts < RESTARTS) {
        // Something was added or removed meanwhile, so the pages have shifted and one may be missing.
        restarts++;
        reading.items.clear();
        reading.read = 0;
        reading.total = null;
        page = 0;
        continue;
      }
      reading.total = answer.total;
      // By ID: when the collection keeps changing, one can come twice.
      for (const item of answer.items) reading.items.set(item.instanceId, item);
      reading.read = reading.items.size;
    }
    // Last, so a folder made meanwhile has a name.
    reading.names = await this.patiently(() => discogs.collectionNames(username));
  }

  /** Asks again when Discogs is busy or doesn't answer, unless it said no. */
  private async patiently<T>(ask: () => Promise<T>): Promise<T> {
    const { retryWaitMs = RETRY_WAIT_MS } = this.options;
    for (let attempt = 1; ; attempt++) {
      try {
        return await ask();
      } catch (err) {
        if (!(err instanceof SourceError && err.temporary) || attempt >= ATTEMPTS) throw err;
        await sleep(retryWaitMs);
      }
    }
  }
}

/** A record in the collection here, and its copies as far as an import cares. */
interface Owned extends Pick<typeof releases.$inferSelect, "id" | "source" | "sourceId" | "albumId" | "artist" | "title"> {
  /** Null: from another source. */
  discogsId: string | null;
  /** Which Discogs copies were imported into it. */
  imported: number[];
  /** How many copies didn't come from an import. */
  own: number;
}

/** What is here to compare a Discogs collection with. */
interface Here {
  owned: Owned[];
  /** Copies at Discogs that an earlier import dealt with, by instance ID. */
  dealtWith: Set<number>;
}

async function loadHere(db: Conn): Promise<Here> {
  const { id, source, sourceId, albumId, artist, title } = releases;
  const rows = await db
    .select({ id, source, sourceId, albumId, artist, title, instanceId: copies.discogsInstanceId })
    .from(copies)
    .innerJoin(releases, eq(copies.releaseId, releases.id));
  const owned = new Map<number, Owned>();
  for (const { instanceId, ...release } of rows) {
    const record = owned.get(release.id) ?? { ...release, discogsId: release.source === "discogs" ? release.sourceId : null, imported: [], own: 0 };
    owned.set(release.id, record);
    if (instanceId === null) record.own++;
    else record.imported.push(instanceId);
  }
  return { owned: [...owned.values()], dealtWith: new Set(await getSetting(db, "discogsImported")) };
}

/** What a turntable plays. */
const RECORD_MEDIA = new Set(["Vinyl", "Shellac", "Flexi-disc", "Lathe Cut", "Acetate"]);

interface SortedOut {
  ready: CollectionItem[];
  choices: { item: CollectionItem; reason: string }[];
  here: CollectionItem[];
}

/**
 * Compares a Discogs collection with the one here. A copy here of the same
 * pressing that belongs to none at Discogs counts as the same one: the owner
 * added it here themselves, or took it out and in again at Discogs.
 */
function sortOut(items: CollectionItem[], { owned, dealtWith }: Here): SortedOut {
  const atDiscogs = new Set(items.map(({ instanceId }) => instanceId));
  const imported = new Set(owned.flatMap((record) => record.imported));
  /** By Discogs ID: copies here that none at Discogs was matched with yet. */
  const unmatched = new Map<string, number>();
  const unlisted: Owned[] = [];
  const pressingsAtDiscogs = new Set(items.map(({ release }) => release.sourceId));
  for (const record of owned) {
    const { discogsId, own, imported: ids } = record;
    const spare = own + ids.filter((id) => !atDiscogs.has(id)).length;
    if (discogsId !== null) unmatched.set(discogsId, spare);
    // Another pressing here only raises a question when Discogs doesn't list that one too.
    if (spare > 0 && !(discogsId !== null && pressingsAtDiscogs.has(discogsId))) unlisted.push(record);
  }
  const others = new AlbumIndex(unlisted);

  const sorted: SortedOut = { ready: [], choices: [], here: [] };
  /** Pressings that came by already. */
  const seen = new Set<string>();
  for (const item of items) {
    const { release, media, instanceId } = item;
    const spare = unmatched.get(release.sourceId) ?? 0;
    const repeated = seen.has(release.sourceId);
    seen.add(release.sourceId);
    if (imported.has(instanceId)) sorted.here.push(item);
    else if (spare > 0) {
      unmatched.set(release.sourceId, spare - 1);
      sorted.here.push(item);
    } else if (dealtWith.has(instanceId)) sorted.choices.push({ item, reason: "You deleted it here" });
    else if (media.length > 0 && !media.some((name) => RECORD_MEDIA.has(name)))
      sorted.choices.push({ item, reason: `Listed as ${[...new Set(media)].join(", ")}` });
    else if (repeated) sorted.choices.push({ item, reason: "Listed more than once" });
    else if (others.has(release)) sorted.choices.push({ item, reason: "Another pressing is here already" });
    else sorted.ready.push(item);
  }
  return sorted;
}

const toChoice = ({ instanceId, release, thumb }: CollectionItem, reason: string): ImportChoice => ({
  instanceId,
  title: release.title,
  artist: release.artist,
  thumb,
  reason,
});

/** Every Discogs collection has these fields, with these IDs. The owner's own ones come after. */
const FIELD = { recordCondition: 1, sleeveCondition: 2, notes: 3 };
/** The folder for whatever isn't in one. */
const UNCATEGORIZED = 1;

/** Discogs' grades. Two of them aren't among VinylKrate's, and become the next one down. */
const grades = new Map<string, { condition: Condition | null; exact: boolean }>([
  ["Mint (M)", { condition: "M", exact: true }],
  ["Near Mint (NM or M-)", { condition: "NM", exact: true }],
  ["Very Good Plus (VG+)", { condition: "VG+", exact: true }],
  ["Very Good (VG)", { condition: "VG", exact: true }],
  ["Good Plus (G+)", { condition: "G", exact: false }],
  ["Good (G)", { condition: "G", exact: true }],
  ["Fair (F)", { condition: "P", exact: false }],
  ["Poor (P)", { condition: "P", exact: true }],
  ["Not Graded", { condition: null, exact: true }],
]);

/** What the owner wrote at Discogs. Whatever has no place of its own here goes in the notes, which only cut off what is longer than they can hold. */
function copyFieldsFrom({ fields, folderId, rating }: CollectionItem, names: CollectionNames): CopyFields {
  const copy = { ...emptyCopy };
  const notes: string[] = [];
  const extra: string[] = [];
  for (const { id, value } of fields) {
    const text = value.trim();
    if (!text) continue;
    if (id === FIELD.notes) {
      notes.push(text);
      continue;
    }
    const grade = id === FIELD.recordCondition || id === FIELD.sleeveCondition ? grades.get(text) : undefined;
    if (grade) copy[id === FIELD.recordCondition ? "recordCondition" : "sleeveCondition"] = grade.condition;
    if (!grade?.exact) extra.push(`${names.fields.get(id) ?? "Discogs"}: ${text}`);
  }
  if (rating !== null) extra.push(`Rating: ${rating} of 5`);
  const folder = folderId === null || folderId === UNCATEGORIZED ? undefined : names.folders.get(folderId)?.trim();
  if (folder && folder.length > MAX_CRATE) extra.push(`Folder: ${folder}`);
  return {
    ...copy,
    crate: folder?.slice(0, MAX_CRATE).trim() || null,
    notes: [...notes, ...extra].join("\n").slice(0, MAX_NOTES).trim() || null,
  };
}
