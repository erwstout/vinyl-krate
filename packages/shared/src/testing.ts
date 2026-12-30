import type { CollectionRecord } from "./records.ts";
import type { Want } from "./wants.ts";

/* Made-up records, for tests only. */

const facts = {
  source: "discogs",
  albumId: null,
  label: null,
  catalogNumber: null,
  year: null,
  country: null,
  format: null,
  genres: [],
  barcodes: [],
  cover: null,
  thumb: null,
  color: null,
  coverPending: false,
  originalYear: null,
} as const;

/** A record in the collection, without copies unless given. */
export const testRecord = (id: number, fields: Partial<CollectionRecord> = {}): CollectionRecord => ({
  ...facts,
  ...{ id, sourceId: String(id), title: `Title ${id}`, artist: `Artist ${id}`, genres: [], barcodes: [], detailsPending: false, copies: [] },
  ...fields,
});

/** A record on the wantlist. */
export const testWant = (id: number, fields: Partial<Want> = {}): Want => ({
  ...facts,
  ...{ id, sourceId: String(id), title: `Title ${id}`, artist: `Artist ${id}`, genres: [], barcodes: [] },
  ...{ anyPressing: true, maxCents: null, notes: null, addedAt: "2026-01-01T00:00:00Z" },
  ...fields,
});
