export interface TracklistTrack {
  position: string;
  title: string;
  duration?: string;
  /** Discogs uses sub_tracks for multi-movement works etc. */
  sub_tracks?: TracklistTrack[];
}

export interface Release {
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
  /** Only present on single-record fetches. */
  tracklist?: TracklistTrack[];
}

export interface DiscogsSearchResult {
  id: number;
  type: string;
  title: string;
  year?: string;
  country?: string;
  label?: string[];
  genre?: string[];
  style?: string[];
  format?: string[];
  catno?: string;
  barcode?: string[];
  thumb?: string;
  cover_image?: string;
}

export interface User {
  id: number;
  username: string;
}
