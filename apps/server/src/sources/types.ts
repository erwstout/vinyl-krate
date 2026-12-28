import type { Detail, Pressing, Track } from "@vinylkrate/shared";

/** Everything a source knows about a pressing that VinylKrate keeps. */
export interface Release extends Omit<Pressing, "thumb" | "cover"> {
  genres: string[];
  tracks: Track[];
  details: Detail[];
}

/** Where a pressing's page is. */
export const sourceUrls = {
  discogs: (id: string) => `https://www.discogs.com/release/${id}`,
  musicbrainz: (id: string) => `https://musicbrainz.org/release/${id}`,
  manual: () => null,
};
