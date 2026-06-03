-- The single user of this instance. Multi-user is explicitly out of scope, but
-- we still model a users table so auth is real (hashed password, sessions).
CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One row per record in the collection. We denormalize the fields we display
-- so the library renders without touching Discogs, and keep the full release
-- payload in `discogs_data` for anything we want to surface later.
CREATE TABLE IF NOT EXISTS releases (
  id                 SERIAL PRIMARY KEY,
  discogs_release_id BIGINT UNIQUE,
  title              TEXT NOT NULL,
  artist             TEXT NOT NULL DEFAULT '',
  year               INTEGER,
  label              TEXT,
  catno              TEXT,
  country            TEXT,
  genres             TEXT[] NOT NULL DEFAULT '{}',
  styles             TEXT[] NOT NULL DEFAULT '{}',
  formats            TEXT[] NOT NULL DEFAULT '{}',
  barcode            TEXT,
  cover_image_url    TEXT,
  thumb_url          TEXT,
  notes              TEXT,
  rating             SMALLINT CHECK (rating BETWEEN 0 AND 5),
  discogs_data       JSONB,
  added_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS releases_added_at_idx ON releases (added_at DESC);
CREATE INDEX IF NOT EXISTS releases_artist_idx ON releases (lower(artist));
CREATE INDEX IF NOT EXISTS releases_title_idx ON releases (lower(title));
