import { type AlbumOf, albumKey } from "@vinylkrate/shared";

/** Answers whether one of many records is the same album, by the rules of `sameAlbum`. An import compares thousands with thousands. */
export class Albums {
  /** By name, whose album IDs that name has. "" for a record without one. */
  private readonly origins = new Map<string, Set<string>>();
  private readonly ids = new Set<string>();

  constructor(albums: AlbumOf[]) {
    for (const album of albums) {
      const { source, albumId } = album;
      if (albumId !== null) this.ids.add(`${source} ${albumId}`);
      const name = albumKey(album);
      const origins = this.origins.get(name) ?? new Set();
      this.origins.set(name, origins.add(albumId === null ? "" : source));
    }
  }

  has(album: AlbumOf): boolean {
    const { source, albumId } = album;
    if (albumId !== null && this.ids.has(`${source} ${albumId}`)) return true;
    const origins = [...(this.origins.get(albumKey(album)) ?? [])];
    // Names only decide where the IDs can't be compared.
    return albumId === null ? origins.length > 0 : origins.some((origin) => origin !== source);
  }
}
