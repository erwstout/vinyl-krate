import { createHash, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { SourceError, USER_AGENT } from "./sources/client.ts";
import { readBytes, TooLargeError } from "./sources/readBytes.ts";

/** Stored names are content hashes, so a name never points at changed bytes. */
const NAME = /^[a-f0-9]{32}\.(jpg|png)$/;
const DOWNLOAD_TIMEOUT_MS = 60_000;

/** What kind of picture it is by its first bytes, or null for anything else. */
function kindOf(bytes: Uint8Array): "jpg" | "png" | null {
  const starts = (...first: number[]) => first.every((byte, i) => bytes[i] === byte);
  if (starts(0xff, 0xd8, 0xff)) return "jpg";
  return starts(0x89, 0x50, 0x4e, 0x47) ? "png" : null;
}

/** Covers or artist photos on disk. Covers are always JPEG, which is what the Cover Art Archive's smaller sizes are. Some photos are PNG. */
export class PictureStore {
  private readonly dir: string;

  constructor(dir: string) {
    this.dir = dir;
    mkdirSync(dir, { recursive: true });
  }

  /** Saves the bytes and returns the stored name. Same bytes, same name. */
  async save(bytes: Uint8Array): Promise<string> {
    const name = `${createHash("sha256").update(bytes).digest("hex").slice(0, 32)}.${kindOf(bytes) ?? "jpg"}`;
    // Under a temporary name first, so a crash never leaves half a picture.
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

  /** A stored picture, or null for an unknown or invalid name. */
  async read(name: string): Promise<Uint8Array<ArrayBuffer> | null> {
    if (!NAME.test(name)) return null;
    return readFile(join(this.dir, name)).catch(() => null);
  }

  /** Deletes every file that isn't in `used`. Returns the used names that have no file: a restored database can name pictures deleted since. */
  async keepOnly(used: (string | null)[]): Promise<Set<string>> {
    const kept = new Set(used.filter((name) => name !== null));
    const missing = new Set(kept);
    for (const name of await readdir(this.dir)) if (!missing.delete(name)) await rm(join(this.dir, name), { force: true });
    return missing;
  }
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
    throw err instanceof SourceError ? err : new SourceError(`${from} didn't answer`, null, err);
  }
}
