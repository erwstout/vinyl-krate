import { Router } from "express";
import {
  DiscogsError,
  getRelease,
  searchByBarcode,
  searchByQuery,
} from "./client.js";

export const discogsRouter = Router();

function handleError(err: unknown, res: import("express").Response): void {
  if (err instanceof DiscogsError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  console.error("[discogs] unexpected error", err);
  res.status(502).json({ error: "Discogs lookup failed" });
}

discogsRouter.get("/barcode/:code", async (req, res) => {
  try {
    const results = await searchByBarcode(req.params.code);
    res.json({ results });
  } catch (err) {
    handleError(err, res);
  }
});

discogsRouter.get("/search", async (req, res) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  if (!q) {
    res.status(400).json({ error: "q query parameter is required" });
    return;
  }
  try {
    const results = await searchByQuery(q);
    res.json({ results });
  } catch (err) {
    handleError(err, res);
  }
});

discogsRouter.get("/release/:id", async (req, res) => {
  const id = Number.parseInt(req.params.id, 10);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: "Invalid release id" });
    return;
  }
  try {
    const release = await getRelease(id);
    res.json(release);
  } catch (err) {
    handleError(err, res);
  }
});
