import { Router } from "express";
import { z } from "zod";
import { getRelease } from "../discogs/client.js";
import {
  deleteRelease,
  existsByDiscogsId,
  getReleaseById,
  insertRelease,
  listReleases,
  updateRelease,
  type NewRelease,
  type SortKey,
} from "./repo.js";

export const libraryRouter = Router();

const SORTS: SortKey[] = ["added", "artist", "title", "year"];

libraryRouter.get("/", async (req, res) => {
  const search =
    typeof req.query.search === "string" ? req.query.search.trim() : undefined;
  const sortParam = typeof req.query.sort === "string" ? req.query.sort : "";
  const sort = SORTS.includes(sortParam as SortKey)
    ? (sortParam as SortKey)
    : "added";
  const releases = await listReleases({ search, sort });
  res.json({ releases });
});

libraryRouter.get("/:id", async (req, res) => {
  const id = Number.parseInt(req.params.id, 10);
  const release = await getReleaseById(id);
  if (!release) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.json({ release });
});

/**
 * Add a release. The happy path is `{ discogsReleaseId }` — we fetch the full
 * release from Discogs server-side and denormalize it. A manual payload (no
 * Discogs id) is also accepted for records that aren't in the database.
 */
const addSchema = z.object({
  discogsReleaseId: z.number().int().positive().optional(),
  title: z.string().min(1).optional(),
  artist: z.string().optional(),
  year: z.number().int().optional(),
  barcode: z.string().optional(),
  coverImageUrl: z.string().url().optional(),
  notes: z.string().optional(),
  rating: z.number().int().min(0).max(5).optional(),
});

libraryRouter.post("/", async (req, res) => {
  const parsed = addSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid release payload" });
    return;
  }
  const body = parsed.data;

  let toInsert: NewRelease;

  if (body.discogsReleaseId) {
    if (await existsByDiscogsId(body.discogsReleaseId)) {
      res.status(409).json({ error: "That release is already in your krate" });
      return;
    }
    try {
      const r = await getRelease(body.discogsReleaseId);
      const primaryImage =
        r.images?.find((i) => i.type === "primary") ?? r.images?.[0];
      toInsert = {
        discogsReleaseId: r.id,
        title: r.title,
        artist: (r.artists ?? []).map((a) => a.name).join(", "),
        year: r.year ?? null,
        label: r.labels?.[0]?.name ?? null,
        catno: r.labels?.[0]?.catno ?? null,
        country: r.country ?? null,
        genres: r.genres ?? [],
        styles: r.styles ?? [],
        formats: (r.formats ?? []).map((f) => f.name),
        barcode:
          body.barcode ??
          r.identifiers?.find((i) => i.type === "Barcode")?.value ??
          null,
        coverImageUrl: primaryImage?.uri ?? null,
        thumbUrl: primaryImage?.uri150 ?? null,
        notes: body.notes ?? null,
        rating: body.rating ?? null,
        discogsData: r,
      };
    } catch (err) {
      res
        .status(502)
        .json({ error: `Could not fetch release: ${(err as Error).message}` });
      return;
    }
  } else if (body.title) {
    toInsert = {
      title: body.title,
      artist: body.artist ?? "",
      year: body.year ?? null,
      barcode: body.barcode ?? null,
      coverImageUrl: body.coverImageUrl ?? null,
      notes: body.notes ?? null,
      rating: body.rating ?? null,
    };
  } else {
    res
      .status(400)
      .json({ error: "Provide either a discogsReleaseId or a title" });
    return;
  }

  const release = await insertRelease(toInsert);
  res.status(201).json({ release });
});

const patchSchema = z.object({
  notes: z.string().nullable().optional(),
  rating: z.number().int().min(0).max(5).nullable().optional(),
});

libraryRouter.patch("/:id", async (req, res) => {
  const id = Number.parseInt(req.params.id, 10);
  const parsed = patchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid patch" });
    return;
  }
  const release = await updateRelease(id, parsed.data);
  if (!release) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.json({ release });
});

libraryRouter.delete("/:id", async (req, res) => {
  const id = Number.parseInt(req.params.id, 10);
  const ok = await deleteRelease(id);
  if (!ok) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.json({ ok: true });
});
