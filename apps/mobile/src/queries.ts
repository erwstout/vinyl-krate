import { type Query, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  type AddRecord,
  type AddWant,
  type Album,
  type ArtistPhotos,
  artistPhotosSchema,
  albumPressingsSchema,
  type CollectionRecord,
  type CopyFields,
  discogsImportSchema,
  discogsStatusSchema,
  importedSchema,
  liveCoverSchema,
  type LookupResult,
  lookupResultSchema,
  type NewCopy,
  type Pressing,
  recordPageSchema,
  recordsSchema,
  type WantFields,
  wantsSchema,
  z,
} from "@vinylkrate/shared";
import { type Api, done, read } from "./api.ts";
import { MINUTE, SECOND } from "./time.ts";
import { useConnection } from "./Session.tsx";

/** While the server looks for a cover, asks again after `wait`. An import's details take longer, so for those it asks less often. */
function whilePending(records: CollectionRecord[] | undefined, wait: number): number | false {
  if (records?.some(({ coverPending }) => coverPending)) return wait;
  return records?.some(({ detailsPending }) => detailsPending) ? 4 * wait : false;
}

/** The whole collection. */
export function useRecords() {
  const { api } = useConnection();
  return useQuery({
    queryKey: ["records"],
    queryFn: () => read(api.records.$get(), recordsSchema),
    refetchInterval: ({ state: { data } }) => whilePending(data, 15 * SECOND),
  });
}

/** The whole wantlist, newest first. */
export function useWants() {
  const { api } = useConnection();
  return useQuery({
    queryKey: ["wants"],
    queryFn: () => read(api.wants.$get(), wantsSchema),
    refetchInterval: ({ state: { data } }) => (data?.some(({ coverPending }) => coverPending) ? 15 * SECOND : false),
  });
}

/** One record with its tracks. */
export function useRecord(id: number) {
  const { api } = useConnection();
  return useQuery({
    queryKey: ["records", id],
    queryFn: () => read(api.records[":id"].$get({ param: { id: String(id) } }), recordPageSchema),
    refetchInterval: ({ state: { data } }) => whilePending(data && [data], 5 * SECOND),
  });
}

/** The address of Discogs' own cover, for a record that has none. */
export function useDiscogsCover(id: number, enabled: boolean) {
  const { api } = useConnection();
  return useQuery({
    queryKey: ["discogs-cover", id],
    queryFn: () => read(api.records[":id"]["discogs-cover"].$get({ param: { id: String(id) } }), liveCoverSchema),
    enabled,
    staleTime: 60 * MINUTE,
  });
}

const photosByArtist = ({ photos }: ArtistPhotos) => new Map(photos.map((photo) => [photo.artist, photo]));

/** The photos of the artists in the collection, by their key. A search for many takes hours, so it only looks for new ones once a minute. */
export function useArtistPhotos() {
  const { api } = useConnection();
  return useQuery({
    queryKey: ["artist-photos"],
    queryFn: () => read(api.artists.photos.$get(), artistPhotosSchema),
    select: photosByArtist,
    refetchInterval: ({ state: { data } }) => (data?.searching ? MINUTE : false),
  });
}

/** The address of Discogs' photo of who made a record. */
export function useDiscogsArtist(recordId: number | undefined, enabled: boolean) {
  const { api } = useConnection();
  return useQuery({
    queryKey: ["discogs-artist", recordId],
    queryFn: () => read(api.records[":id"]["discogs-artist"].$get({ param: { id: String(recordId) } }), liveCoverSchema),
    enabled: enabled && recordId !== undefined,
    staleTime: 60 * MINUTE,
  });
}

export type LookupQuery = { q: string } | { barcode: string };

export const lookupOptions = (api: Api, query: LookupQuery) => ({
  queryKey: ["lookup", query],
  queryFn: () => read(api.lookups.$get({ query }), lookupResultSchema),
  // With a problem there may be more next time.
  staleTime: ({ state: { data } }: Query<LookupResult>) => (data?.problem ? 0 : 10 * MINUTE),
});

/** Searches Discogs or MusicBrainz. Null: nothing to search for yet. */
export function useLookup(query: LookupQuery | null) {
  const { api } = useConnection();
  return useQuery({ ...lookupOptions(api, query ?? { q: "" }), enabled: query !== null });
}

/** Every vinyl pressing of an album, not only those a search found. */
export function useAlbumPressings({ source, albumId, artist }: Album, enabled: boolean) {
  const { api } = useConnection();
  return useQuery({
    queryKey: ["pressings", source, albumId],
    queryFn: async (): Promise<Pressing[]> => {
      const pressings = await read(api.lookups[":source"][":album"].pressings.$get({ param: { source, album: albumId! } }), albumPressingsSchema);
      return pressings.map((pressing) => ({ ...pressing, artist }));
    },
    enabled: enabled && albumId !== null,
    staleTime: 10 * MINUTE,
  });
}

/** A change to the collection or the wantlist. What is added to the one can leave the other. It is done once it is saved: loading everything again goes on behind it. */
function useCollectionChange<Input, Result>(change: (api: Api, input: Input) => Promise<Result>) {
  const { api } = useConnection();
  const queries = useQueryClient();
  return useMutation({
    mutationFn: (input: Input) => change(api, input),
    onSuccess: () => {
      for (const key of ["records", "wants", "artist-photos"]) void queries.invalidateQueries({ queryKey: [key] });
    },
  });
}

export const useAddRecord = () => useCollectionChange((api, json: AddRecord) => read(api.records.$post({ json }), z.object({ id: z.number() })));

export const useAddCopy = () =>
  useCollectionChange((api, { recordId, copy }: { recordId: number; copy: NewCopy }) =>
    done(api.records[":id"].copies.$post({ param: { id: String(recordId) }, json: copy })),
  );

export const useUpdateCopy = () =>
  useCollectionChange((api, { id, fields }: { id: string; fields: CopyFields }) => done(api.copies[":id"].$put({ param: { id }, json: fields })));

export const useDeleteCopy = () => useCollectionChange((api, id: string) => done(api.copies[":id"].$delete({ param: { id } })));

export const useAddWant = () => useCollectionChange((api, json: AddWant) => done(api.wants.$post({ json })));

export const useUpdateWant = () =>
  useCollectionChange((api, { id, fields }: { id: number; fields: WantFields }) => done(api.wants[":id"].$put({ param: { id: String(id) }, json: fields })));

export const useDeleteWant = () => useCollectionChange((api, id: number) => done(api.wants[":id"].$delete({ param: { id: String(id) } })));

const IMPORT = ["discogs-import"];

/** Makes the server read the owner's Discogs collection. It adds nothing yet. */
export function useStartImport() {
  const { api } = useConnection();
  const queries = useQueryClient();
  return useMutation({
    mutationFn: () => read(api.imports.discogs.$post(), discogsImportSchema),
    onSuccess: (state) => queries.setQueryData(IMPORT, state),
  });
}

/** How far that is. */
export function useImport(started: boolean) {
  const { api } = useConnection();
  return useQuery({
    queryKey: IMPORT,
    queryFn: () => read(api.imports.discogs.$get(), discogsImportSchema),
    enabled: started,
    refetchInterval: ({ state: { data } }) => (data?.status === "reading" ? SECOND : false),
  });
}

/** Adds what is ready, and of the choices those with these IDs. */
export const useAddImport = () => useCollectionChange((api, chosen: number[]) => read(api.imports.discogs.add.$post({ json: { chosen } }), importedSchema));

/** Whose Discogs token the server has. */
export function useDiscogs() {
  const { api } = useConnection();
  return useQuery({ queryKey: ["discogs"], queryFn: () => read(api.settings.discogs.$get(), discogsStatusSchema) });
}

/** Saves a token, or removes it when given null. */
export function useSetDiscogsToken() {
  const { api } = useConnection();
  const queries = useQueryClient();
  return useMutation({
    mutationFn: (token: string | null) => done(token === null ? api.settings.discogs.$delete() : api.settings.discogs.$put({ json: { token } })),
    // Lookups can find other things now.
    onSuccess: () =>
      Promise.all(["discogs", "discogs-cover", "discogs-artist", "lookup", "pressings"].map((key) => queries.invalidateQueries({ queryKey: [key] }))),
  });
}
