import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { albumKey, type Condition, copyFieldsSchema, type DiscogsImport, emptyCopy, type Imported, type ImportChoice } from "@vinylkrate/shared";
import { eq } from "drizzle-orm";
import type { Conn, Db } from "./db/client.ts";
import { copies, releases } from "./db/schema.ts";
import { AppError, errorMessage } from "./errors.ts";
import { log } from "./log.ts";
import type { Lookups } from "./lookups.ts";
import { SourceError } from "./sources/client.ts";
import type { CollectionItem, CollectionNames, Discogs } from "./sources/discogs.ts";
import { dropFoundWants } from "./wants.ts";

/** How often a page is asked for before giving up. */
const ATTEMPTS = 4;
/** Discogs counts calls per minute, so four tries this far apart outlast a busy one. */
const RETRY_WAIT_MS = 20_000;
/** Two rows of nine on the phone. */
const THUMBS = 18;

/** Everything read from Discogs, before any of it is added. */
interface Reading {
  read: number;
  total: number | null;
  items: Map<number, CollectionItem>;
  names: CollectionNames | null;
  done: boolean;
  problem: string | null;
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
      const reading: Reading = { read: 0, total: null, items: new Map(), names: null, done: false, problem: null };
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
    const { ready, choices, here } = sortOut(items, await loadOwned(this.options.db));
    const total = Math.max(reading.total ?? 0, items.length);
    return {
      status: "ready",
      total,
      ready: ready.length,
      here: here.length,
      choices: choices.map(({ item, reason }) => toChoice(item, reason)),
      unreadable: total - items.length,
      thumbs: ready.flatMap(({ thumb }) => thumb ?? []).slice(0, THUMBS),
    };
  }

  /**
   * Adds what is ready, and the choices with these IDs. Doing it again adds
   * nothing twice, so the phone can repeat it after a lost answer.
   */
  async add(chosen: number[]): Promise<Imported> {
    const { reading } = this;
    const names = reading?.names;
    // Half a collection isn't offered, so it can't be added either.
    if (!reading?.done || reading.problem !== null || !names) throw new AppError("This list is out of date. Open the import again.", 409);
    const added = await this.options.db.transaction(async (tx) => {
      const owned = await loadOwned(tx);
      // Sorted out again: someone may have added a record since the phone showed the list.
      const { ready, choices } = sortOut([...reading.items.values()], owned);
      const wanted = new Set(chosen);
      const adding = [...ready, ...choices.flatMap(({ item }) => (wanted.has(item.instanceId) ? [item] : []))];
      // Oldest first, so IDs follow the order they were added in.
      adding.sort((a, b) => (a.addedAt ?? "").localeCompare(b.addedAt ?? ""));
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
          ...toCopy(item, names),
          id: randomUUID(),
          releaseId,
          discogsInstanceId: item.instanceId,
          // Undefined: now.
          addedAt: item.addedAt ?? undefined,
        });
      }
      await dropFoundWants(tx, [...releaseIds]);
      return adding.length;
    });
    if (added > 0) this.options.onAdded?.();
    return { added };
  }

  private async readAll(reading: Reading, discogs: Discogs, username: string): Promise<void> {
    reading.names = await this.patiently(() => discogs.collectionNames(username));
    for (let page = 1, pages = 1; page <= pages; page++) {
      // The token was changed.
      if (this.reading !== reading) return;
      const answer = await this.patiently(() => discogs.collectionPage(username, page));
      pages = answer.pages;
      reading.total = answer.total;
      // By ID: when something is added or removed meanwhile, one can come twice.
      for (const item of answer.items) reading.items.set(item.instanceId, item);
      reading.read = reading.items.size;
    }
  }

  /** Asks again when Discogs is busy or doesn't answer, unless it said no. */
  private async patiently<T>(ask: () => Promise<T>): Promise<T> {
    const { retryWaitMs = RETRY_WAIT_MS } = this.options;
    for (let attempt = 1; ; attempt++) {
      try {
        return await ask();
      } catch (err) {
        const final = !(err instanceof SourceError) || (err.answered !== null && err.answered < 500 && err.answered !== 429);
        if (final || attempt >= ATTEMPTS) throw err;
        await sleep(retryWaitMs);
      }
    }
  }
}

/** A record in the collection here, and its copies as far as an import cares. */
interface Owned {
  id: number;
  source: string;
  sourceId: string | null;
  albumId: string | null;
  artist: string;
  title: string;
  /** Which Discogs copies were imported into it. */
  imported: number[];
  /** How many copies didn't come from an import. */
  own: number;
}

async function loadOwned(db: Conn): Promise<Owned[]> {
  const { id, source, sourceId, albumId, artist, title } = releases;
  const rows = await db
    .select({ id, source, sourceId, albumId, artist, title, instanceId: copies.discogsInstanceId })
    .from(copies)
    .innerJoin(releases, eq(copies.releaseId, releases.id));
  const owned = new Map<number, Owned>();
  for (const { instanceId, ...release } of rows) {
    const record = owned.get(release.id) ?? { ...release, imported: [], own: 0 };
    owned.set(release.id, record);
    if (instanceId === null) record.own++;
    else record.imported.push(instanceId);
  }
  return [...owned.values()];
}

/** What a turntable plays. */
const RECORD_MEDIA = new Set(["Vinyl", "Shellac", "Flexi-disc", "Lathe Cut", "Acetate"]);

interface SortedOut {
  ready: CollectionItem[];
  choices: { item: CollectionItem; reason: string }[];
  here: CollectionItem[];
}

/**
 * Compares a Discogs collection with the one here. A copy that wasn't imported
 * but is of the same pressing counts as the same one: the owner added it here
 * themselves.
 */
function sortOut(items: CollectionItem[], owned: Owned[]): SortedOut {
  const imported = new Set(owned.flatMap((record) => record.imported));
  /** By Discogs ID: copies added here that no copy at Discogs was matched with yet. */
  const unmatched = new Map(owned.flatMap(({ source, sourceId, own }) => (source === "discogs" && sourceId ? [[sourceId, own] as const] : [])));
  const atDiscogs = new Set(items.map(({ release }) => release.sourceId));
  // Another pressing here only raises a question when Discogs doesn't list that one too.
  const others = new Albums(owned.filter(({ source, sourceId, own }) => own > 0 && !(source === "discogs" && sourceId !== null && atDiscogs.has(sourceId))));

  const sorted: SortedOut = { ready: [], choices: [], here: [] };
  /** Pressings that came by already. */
  const seen = new Set<string>();
  for (const item of items) {
    const { release, media, instanceId } = item;
    const own = unmatched.get(release.sourceId) ?? 0;
    const repeated = seen.has(release.sourceId);
    seen.add(release.sourceId);
    if (imported.has(instanceId)) sorted.here.push(item);
    else if (own > 0) {
      unmatched.set(release.sourceId, own - 1);
      sorted.here.push(item);
    } else if (media.length > 0 && !media.some((name) => RECORD_MEDIA.has(name)))
      sorted.choices.push({ item, reason: `Listed as ${[...new Set(media)].join(", ")}` });
    else if (repeated) sorted.choices.push({ item, reason: "Listed more than once" });
    else if (others.has(release)) sorted.choices.push({ item, reason: "Another pressing is here already" });
    else sorted.ready.push(item);
  }
  return sorted;
}

type AlbumOf = Pick<Owned, "source" | "albumId" | "artist" | "title">;

/** Answers whether one of many records is the same album, by the rules of `sameAlbum`. Thousands are compared with thousands. */
class Albums {
  private readonly ids = new Set<string>();
  private readonly names = new Set<string>();
  /** Names of the ones a Discogs ID can't be compared with. */
  private readonly namesWithoutId = new Set<string>();

  constructor(albums: AlbumOf[]) {
    for (const album of albums) {
      const name = albumKey(album);
      this.names.add(name);
      if (album.source === "discogs" && album.albumId !== null) this.ids.add(album.albumId);
      else this.namesWithoutId.add(name);
    }
  }

  has(album: AlbumOf): boolean {
    if (album.albumId === null) return this.names.has(albumKey(album));
    return this.ids.has(album.albumId) || this.namesWithoutId.has(albumKey(album));
  }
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
const grades: Record<string, { condition: Condition | null; exact: boolean }> = {
  "Mint (M)": { condition: "M", exact: true },
  "Near Mint (NM or M-)": { condition: "NM", exact: true },
  "Very Good Plus (VG+)": { condition: "VG+", exact: true },
  "Very Good (VG)": { condition: "VG", exact: true },
  "Good Plus (G+)": { condition: "G", exact: false },
  "Good (G)": { condition: "G", exact: true },
  "Fair (F)": { condition: "P", exact: false },
  "Poor (P)": { condition: "P", exact: true },
  "Not Graded": { condition: null, exact: true },
};

const { crate: crateSchema, notes: notesSchema } = copyFieldsSchema.shape;

/** What the owner wrote at Discogs. Whatever has no place of its own here goes in the notes, so nothing gets lost. */
function toCopy({ fields, folderId, rating }: CollectionItem, names: CollectionNames) {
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
    const grade = id === FIELD.recordCondition || id === FIELD.sleeveCondition ? grades[text] : undefined;
    if (grade) copy[id === FIELD.recordCondition ? "recordCondition" : "sleeveCondition"] = grade.condition;
    if (!grade?.exact) extra.push(`${names.fields.get(id) ?? "Discogs"}: ${text}`);
  }
  if (rating !== null) extra.push(`Rating: ${rating} of 5`);
  const folder = folderId === null || folderId === UNCATEGORIZED ? undefined : names.folders.get(folderId);
  return {
    ...copy,
    crate: crateSchema.parse(folder?.trim().slice(0, 100) ?? null),
    notes: notesSchema.parse([...notes, ...extra].join("\n").trim().slice(0, 5000)),
  };
}
