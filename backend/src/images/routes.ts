import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Router } from "express";
import { env } from "../env.js";

export const imagesRouter = Router();

/**
 * Discogs cover art requires an authenticated request (and is hotlink/CORS
 * unfriendly), so we proxy it through the backend with the API token +
 * User-Agent and cache each image on disk. Subsequent loads are served straight
 * from the cache, which also keeps us well under Discogs' rate limit.
 *
 * Only Discogs-hosted URLs are proxied — this is not an open image relay.
 */
const ALLOWED_HOSTS = new Set([
  "i.discogs.com",
  "img.discogs.com",
  "api-img.discogs.com",
]);

let cacheReady: Promise<void> | null = null;
function ensureCacheDir(): Promise<void> {
  cacheReady ??= mkdir(env.imageCacheDir, { recursive: true }).then(
    () => undefined,
  );
  return cacheReady;
}

imagesRouter.get("/", async (req, res) => {
  const url = typeof req.query.url === "string" ? req.query.url : "";
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    res.status(400).json({ error: "Invalid url" });
    return;
  }
  if (parsed.protocol !== "https:" || !ALLOWED_HOSTS.has(parsed.host)) {
    res.status(400).json({ error: "URL host not allowed" });
    return;
  }

  await ensureCacheDir();
  const key = createHash("sha256").update(url).digest("hex");
  const cachePath = join(env.imageCacheDir, key);

  // Serve from cache when present.
  try {
    await stat(cachePath);
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    res.setHeader("X-Cache", "HIT");
    createReadStream(cachePath).pipe(res);
    return;
  } catch {
    // fall through to fetch
  }

  try {
    const upstream = await fetch(url, {
      headers: {
        "User-Agent": env.discogs.userAgent,
        ...(env.discogs.token
          ? { Authorization: `Discogs token=${env.discogs.token}` }
          : {}),
      },
    });
    if (!upstream.ok || !upstream.body) {
      res.status(502).json({ error: `Image fetch failed (${upstream.status})` });
      return;
    }
    const contentType = upstream.headers.get("content-type") ?? "image/jpeg";
    const buffer = Buffer.from(await upstream.arrayBuffer());
    await writeFile(cachePath, buffer);

    res.setHeader("Content-Type", contentType);
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    res.setHeader("X-Cache", "MISS");
    res.send(buffer);
  } catch (err) {
    console.error("[images] proxy error", err);
    res.status(502).json({ error: "Image fetch failed" });
  }
});
