import type { Condition, Detail, PhotoCredit, Source, Track } from "@vinylkrate/shared";
import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

const now = sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`;

/** One value per key, stored as JSON. */
export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value", { mode: "json" }).notNull(),
  updatedAt: text("updated_at").notNull().default(now),
});

/** The pressings in the collection and on the wantlist. Only what a source says about them, never the owner's own words: those are in `copies` and `wants`. */
export const releases = sqliteTable(
  "releases",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    source: text("source").$type<Source>().notNull(),
    /** Null when typed in by hand. */
    sourceId: text("source_id"),
    /** The source's ID for the album: a Discogs master or a MusicBrainz release group. */
    albumId: text("album_id"),
    title: text("title").notNull(),
    artist: text("artist").notNull(),
    label: text("label"),
    catalogNumber: text("catalog_number"),
    year: integer("year"),
    country: text("country"),
    format: text("format"),
    genres: text("genres", { mode: "json" }).$type<string[]>().notNull(),
    barcodes: text("barcodes", { mode: "json" }).$type<string[]>().notNull(),
    tracks: text("tracks", { mode: "json" }).$type<Track[]>().notNull(),
    details: text("details", { mode: "json" }).$type<Detail[]>().notNull(),
    /** Stored names of the cover, large and small. Only ones that may be kept: see covers.ts. */
    cover: text("cover"),
    thumb: text("thumb"),
    color: text("color"),
    /** When looking for a cover last came to an answer, found or not. Null: still to do. */
    coverCheckedAt: text("cover_checked_at"),
    /** Imported with only the basics: the rest is still to be looked up. */
    detailsPending: integer("details_pending", { mode: "boolean" }).notNull().default(false),
    /** When the album first came out, in whatever form. */
    originalYear: integer("original_year"),
    /** When that was last looked up, found or not. Null: still to do. */
    originalYearCheckedAt: text("original_year_checked_at"),
    fetchedAt: text("fetched_at").notNull().default(now),
  },
  (t) => [uniqueIndex("releases_source_idx").on(t.source, t.sourceId)],
);

/** The records on the shelf: two of the same pressing are two rows. */
export const copies = sqliteTable(
  "copies",
  {
    /** Made by the phone. */
    id: text("id").primaryKey(),
    releaseId: integer("release_id")
      .notNull()
      .references(() => releases.id, { onDelete: "cascade" }),
    recordCondition: text("record_condition").$type<Condition>(),
    sleeveCondition: text("sleeve_condition").$type<Condition>(),
    paidCents: integer("paid_cents"),
    /** YYYY-MM-DD. */
    boughtOn: text("bought_on"),
    boughtAt: text("bought_at"),
    crate: text("crate"),
    notes: text("notes"),
    addedAt: text("added_at").notNull().default(now),
    /** Which copy in the owner's Discogs collection this was imported from, so importing again doesn't add it twice. */
    discogsInstanceId: integer("discogs_instance_id"),
  },
  (t) => [index("copies_release_idx").on(t.releaseId), uniqueIndex("copies_discogs_instance_idx").on(t.discogsInstanceId)],
);

/** The records being looked for. */
export const wants = sqliteTable("wants", {
  releaseId: integer("release_id")
    .primaryKey()
    .references(() => releases.id, { onDelete: "cascade" }),
  /** False: only this pressing will do. */
  anyPressing: integer("any_pressing", { mode: "boolean" }).notNull().default(true),
  maxCents: integer("max_cents"),
  notes: text("notes"),
  addedAt: text("added_at").notNull().default(now),
});

/** The artists whose photo was looked for. Without a photo: there was none. */
export const artists = sqliteTable("artists", {
  /** See artistKey: it is what records of the same artist share. */
  key: text("key").primaryKey(),
  /** Stored names of the photo, large and small. */
  photo: text("photo"),
  thumb: text("thumb"),
  credit: text("credit", { mode: "json" }).$type<PhotoCredit>(),
  /** Their newest record at the time. A newer one can tell who they are when the others couldn't. */
  newestReleaseId: integer("newest_release_id").notNull(),
  checkedAt: text("checked_at").notNull().default(now),
});
