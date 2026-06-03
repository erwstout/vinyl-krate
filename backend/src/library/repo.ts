import { query } from "../db/pool.js";

export interface TracklistTrack {
  position: string;
  title: string;
  duration?: string;
}

export interface ReleaseRow {
  id: number;
  discogs_release_id: number | null;
  title: string;
  artist: string;
  year: number | null;
  label: string | null;
  catno: string | null;
  country: string | null;
  genres: string[];
  styles: string[];
  formats: string[];
  barcode: string | null;
  cover_image_url: string | null;
  thumb_url: string | null;
  notes: string | null;
  rating: number | null;
  added_at: string;
  /** Present only on single-record fetches (extracted from discogs_data). */
  tracklist?: TracklistTrack[];
}

export interface NewRelease {
  discogsReleaseId?: number | null;
  title: string;
  artist?: string;
  year?: number | null;
  label?: string | null;
  catno?: string | null;
  country?: string | null;
  genres?: string[];
  styles?: string[];
  formats?: string[];
  barcode?: string | null;
  coverImageUrl?: string | null;
  thumbUrl?: string | null;
  notes?: string | null;
  rating?: number | null;
  discogsData?: unknown;
}

const SELECT_COLS = `
  id, discogs_release_id, title, artist, year, label, catno, country,
  genres, styles, formats, barcode, cover_image_url, thumb_url, notes,
  rating, added_at
`;

export type SortKey = "added" | "artist" | "title" | "year";

export async function listReleases(opts: {
  search?: string;
  sort?: SortKey;
}): Promise<ReleaseRow[]> {
  const params: unknown[] = [];
  let where = "";
  if (opts.search) {
    params.push(`%${opts.search.toLowerCase()}%`);
    where = `WHERE lower(artist) LIKE $1 OR lower(title) LIKE $1`;
  }

  const orderBy = {
    added: "added_at DESC",
    artist: "lower(artist) ASC, year ASC",
    title: "lower(title) ASC",
    year: "year DESC NULLS LAST",
  }[opts.sort ?? "added"];

  const { rows } = await query<ReleaseRow>(
    `SELECT ${SELECT_COLS} FROM releases ${where} ORDER BY ${orderBy}`,
    params,
  );
  return rows;
}

export async function getReleaseById(id: number): Promise<ReleaseRow | null> {
  const { rows } = await query<ReleaseRow>(
    `SELECT ${SELECT_COLS},
            COALESCE(
              (SELECT jsonb_agg(t ORDER BY ordinality)
               FROM jsonb_array_elements(discogs_data->'tracklist') WITH ORDINALITY AS t),
              '[]'::jsonb
            ) AS tracklist
     FROM releases WHERE id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

export async function insertRelease(r: NewRelease): Promise<ReleaseRow> {
  const { rows } = await query<ReleaseRow>(
    `INSERT INTO releases (
       discogs_release_id, title, artist, year, label, catno, country,
       genres, styles, formats, barcode, cover_image_url, thumb_url,
       notes, rating, discogs_data
     ) VALUES (
       $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16
     )
     ON CONFLICT (discogs_release_id) DO UPDATE SET
       title = EXCLUDED.title,
       artist = EXCLUDED.artist
     RETURNING ${SELECT_COLS}`,
    [
      r.discogsReleaseId ?? null,
      r.title,
      r.artist ?? "",
      r.year ?? null,
      r.label ?? null,
      r.catno ?? null,
      r.country ?? null,
      r.genres ?? [],
      r.styles ?? [],
      r.formats ?? [],
      r.barcode ?? null,
      r.coverImageUrl ?? null,
      r.thumbUrl ?? null,
      r.notes ?? null,
      r.rating ?? null,
      r.discogsData ? JSON.stringify(r.discogsData) : null,
    ],
  );
  return rows[0];
}

export async function updateRelease(
  id: number,
  patch: { notes?: string | null; rating?: number | null },
): Promise<ReleaseRow | null> {
  const { rows } = await query<ReleaseRow>(
    `UPDATE releases
       SET notes = COALESCE($2, notes),
           rating = COALESCE($3, rating)
     WHERE id = $1
     RETURNING ${SELECT_COLS}`,
    [id, patch.notes ?? null, patch.rating ?? null],
  );
  return rows[0] ?? null;
}

export async function deleteRelease(id: number): Promise<boolean> {
  const { rowCount } = await query("DELETE FROM releases WHERE id = $1", [id]);
  return (rowCount ?? 0) > 0;
}

export async function existsByDiscogsId(discogsId: number): Promise<boolean> {
  const { rows } = await query<{ exists: boolean }>(
    "SELECT EXISTS(SELECT 1 FROM releases WHERE discogs_release_id = $1) AS exists",
    [discogsId],
  );
  return rows[0]?.exists ?? false;
}
