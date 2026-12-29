import { createHash, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { desc, eq, gt, isNull, or } from "drizzle-orm";
import { oneAtATime } from "./background.ts";
import { coverColor } from "./coverColor.ts";
import type { Db } from "./db/client.ts";
import { releases } from "./db/schema.ts";
import { errorMessage } from "./errors.ts";
import { log } from "./log.ts";
import { SourceError, USER_AGENT } from "./sources/client.ts";
import { COVER_ART_ARCHIVE, type CoverSubject, type MusicBrainz } from "./sources/musicbrainz.ts";
import { readBytes, TooLargeError } from "./sources/readBytes.ts";
import { HOUR } from "./time.ts";

/** Stored names are content hashes, so a name never points at changed bytes. */
const NAME = /^[a-f0-9]{32}\.(jpg|png)$/;
/** By width in pixels. Real ones are about a tenth of this. */
const MAX_BYTES = { 1200: 10 * 1024 * 1024, 500: 3 * 1024 * 1024 } as const;
const DOWNLOAD_TIMEOUT_MS = 60_000;

/** What kind of picture it is by its first bytes, or null for anything else. */
function kindOf(bytes: Uint8Array): "jpg" | "png" | null {
  const starts = (...first: number[]) => first.every((byte, i) => bytes[i] === byte);
  if (starts(0xff, 0xd8, 0xff)) return "jpg";
  return starts(0x89, 0x50, 0x4e, 0x47) ? "png" : null;
}

/** Covers or artist photos on disk. Covers are always JPEG, which is what the Cover Art Archive's smaller sizes are. Some photos are PNG. */
export class CoverStore {
  private readonly dir: string;

  constructor(dir: string) {
    this.dir = dir;
    mkdirSync(dir, { recursive: true });
  }

  /** Saves the bytes and returns the stored name. Same bytes, same name. */
  async save(bytes: Uint8Array): Promise<string> {
    const name = `${createHash("sha256").update(bytes).digest("hex").slice(0, 32)}.${kindOf(bytes) ?? "jpg"}`;
    // Under a temporary name first, so a crash never leaves half a cover.
    const temporary = join(this.dir, `${randomUUID()}.tmp`);
    try {
      await writeFile(temporary, bytes);
      await rename(temporary, join(this.dir, name));
    } catch (err) {
      await rm(temporary, { force: true });
      throw err;
    }
    return name;
  }

  /** A stored cover, or null for an unknown or invalid name. */
  async read(name: string): Promise<Uint8Array<ArrayBuffer> | null> {
    if (!NAME.test(name)) return null;
    return readFile(join(this.dir, name)).catch(() => null);
  }

  /** Deletes every file that isn't in `used`. */
  async keepOnly(used: Set<string>): Promise<void> {
    for (const name of await readdir(this.dir)) if (!used.has(name)) await rm(join(this.dir, name), { force: true });
  }
}

type Release = typeof releases.$inferSelect;

export interface CoverFinderOptions {
  db: Db;
  store: CoverStore;
  musicBrainz: MusicBrainz;
  fetch?: typeof fetch;
}

/**
 * Finds covers for the records in the collection, one at a time in the
 * background. Only from the Cover Art Archive: Discogs doesn't allow keeping
 * its pictures. A record without a cover there is left without one; a search
 * that fails is tried again within the hour.
 */
export class CoverFinder {
  private readonly options: CoverFinderOptions;
  /** Looks for every cover still to do. Never rejects. */
  readonly run = oneAtATime("Looking for covers", () => this.findAll());
  private timer: NodeJS.Timeout | null = null;
  private stopped = false;

  constructor(options: CoverFinderOptions) {
    this.options = options;
  }

  /** Cleans up after deleted records, then looks now and every hour. */
  start(): void {
    void this.removeUnused()
      .catch((err: unknown) => log.warn(`Couldn't clean up old covers: ${errorMessage(err)}`))
      // Not at the same time: a new cover is a file first and in the database after.
      .then(() => this.run());
    this.timer = setInterval(() => void this.run(), HOUR);
    this.timer.unref();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
  }

  private async findAll(): Promise<void> {
    const { db } = this.options;
    const tried = new Set<number>();
    while (!this.stopped) {
      // The newest first, asked again each time: a record someone just added goes before the rest of a long import.
      const waiting = await db.select({ id: releases.id }).from(releases).where(isNull(releases.coverCheckedAt)).orderBy(desc(releases.id));
      const next = waiting.find(({ id }) => !tried.has(id));
      if (!next) return;
      tried.add(next.id);
      const release = await db.select().from(releases).where(eq(releases.id, next.id)).get();
      if (!release) continue;
      try {
        const found = await this.find(release);
        await db
          .update(releases)
          .set({ ...found, coverCheckedAt: new Date().toISOString() })
          .where(eq(releases.id, release.id));
      } catch (err) {
        log.warn(`No answer yet about the cover for record ${release.id}: ${errorMessage(err)}`);
      }
    }
  }

  private async find(release: Release): Promise<{ cover: string; thumb: string; color: string | null } | null> {
    const { store } = this.options;
    let failed: SourceError | null = null;
    for await (const subject of coverSubjects(this.options.musicBrainz, release)) {
      try {
        const [large, small] = await Promise.all([this.download(subject, 1200), this.download(subject, 500)]);
        if (!small) continue;
        const thumb = await store.save(small);
        return { thumb, cover: large ? await store.save(large) : thumb, color: coverColor(small) };
      } catch (err) {
        // The next place may work. If none does, this one is worth another try later.
        if (!(err instanceof SourceError)) throw err;
        failed = err;
      }
    }
    if (failed) throw failed;
    return null;
  }

  /** The front cover, or null when there is none. */
  private download({ type, id }: CoverSubject, size: 500 | 1200): Promise<Uint8Array | null> {
    const url = `${COVER_ART_ARCHIVE}/${type}/${id}/front-${size}`;
    return downloadPicture(url, { from: "The Cover Art Archive", maxBytes: MAX_BYTES[size], fetch: this.options.fetch });
  }

  private async removeUnused(): Promise<void> {
    const { db, store } = this.options;
    const rows = await db
      .select({ cover: releases.cover, thumb: releases.thumb })
      .from(releases)
      .where(or(gt(releases.cover, ""), gt(releases.thumb, "")));
    await store.keepOnly(new Set(rows.flatMap(({ cover, thumb }) => [cover, thumb]).filter((name) => name !== null)));
  }
}

/** What MusicBrainz may know this record as, the exact pressing before the album. */
export async function* coverSubjects(
  musicBrainz: MusicBrainz,
  { source, sourceId, albumId, barcodes, artist, title }: Pick<Release, "source" | "sourceId" | "albumId" | "barcodes" | "artist" | "title">,
): AsyncGenerator<CoverSubject> {
  if (source === "musicbrainz") {
    if (sourceId) yield { type: "release", id: sourceId };
    if (albumId) yield { type: "release-group", id: albumId };
    return;
  }
  if (source === "discogs") {
    const pressing = sourceId && (await musicBrainz.fromDiscogs("release", sourceId));
    if (pressing) yield pressing;
    const album = albumId && (await musicBrainz.fromDiscogs("master", albumId));
    if (album) yield album;
    if (barcodes[0]) {
      const [match] = await musicBrainz.searchBarcode(barcodes[0]);
      if (match) yield { type: "release", id: match.sourceId };
    }
  }
  const album = await musicBrainz.album(artist, title);
  if (album) yield album;
}

/** A picture to keep, or null when it isn't there or isn't a JPEG (or a PNG, with `png`). Throws a SourceError when another try could work. */
export async function downloadPicture(
  url: string,
  { from, maxBytes, png = false, fetch: fetchImpl = fetch }: { from: string; maxBytes: number; png?: boolean; fetch?: typeof fetch },
): Promise<Uint8Array | null> {
  try {
    const res = await fetchImpl(url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
    if (res.ok) {
      const bytes = await readBytes(res, maxBytes);
      const kind = kindOf(bytes);
      return kind === "jpg" || (png && kind === "png") ? bytes : null;
    }
    await res.body?.cancel();
    // Not there, or taken down. Asking again wouldn't change that.
    if (res.status < 500 && res.status !== 408 && res.status !== 429) return null;
    throw new SourceError(`${from} answered with an error (${res.status})`, res.status);
  } catch (err) {
    if (err instanceof TooLargeError) return null;
    throw err instanceof SourceError ? err : new SourceError(`${from} didn't answer`);
  }
}
