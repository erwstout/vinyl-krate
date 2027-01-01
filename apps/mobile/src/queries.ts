import { type Query, type QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  type AddImport,
  type AddRecord,
  type ChangeWant,
  type Album,
  type ArtistPhotos,
  artistPhotosSchema,
  albumPressingsSchema,
  type CollectionRecord,
  type CopyFields,
  copyFieldsSchema,
  type FoundPressing,
  discogsImportSchema,
  discogsStatusSchema,
  importedSchema,
  liveCoverSchema,
  type LookupResult,
  lookupResultSchema,
  type NewCopy,
  type Pressing,
  type RecordPage,
  recordPageSchema,
  recordsSchema,
  type Want,
  wantFieldsSchema,
  wantsSchema,
  z,
} from "@vinylkrate/shared";
import { useEffect, useMemo, useState } from "react";
import { afterChange } from "./afterChange.ts";
import { type Api, done, read } from "./api.ts";
import { isKept } from "./kept.ts";
import { asPage, withCopy, withoutCopies } from "./collection.ts";
import { MINUTE, SECOND } from "./time.ts";
import { useConnection } from "./Session.tsx";

/** While the server looks for a cover, asks again after `wait`. */
const whileCoverPending = (records: { coverPending: boolean }[] | undefined, wait: number) =>
  records?.some(({ coverPending }) => coverPending) ? wait : false;

/** How long the large lists count as fresh. Without it every screen that opens loads them again, over whatever signal a store has. Changes made here always do. */
const LIST_FRESH = MINUTE;

/** The lists stay while the app is open, so going back to it never starts with a spinner. It still loads again behind that. */
const KEPT = { gcTime: Number.POSITIVE_INFINITY };

export const recordsOptions = (api: Api) => ({
  queryKey: ["records"],
  queryFn: () => read(api.records.$get(), recordsSchema),
  staleTime: LIST_FRESH,
  ...KEPT,
});

/** The whole collection. */
export function useRecords() {
  const { api } = useConnection();
  return useQuery({
    ...recordsOptions(api),
    refetchInterval: ({ state: { data } }) => whileCoverPending(data, 15 * SECOND),
  });
}

/** The same, for telling what isn't in it: missing while it is only known from the last time the app was open. */
export function useCurrentRecords() {
  const collection = useRecords();
  const { data, error, refetch } = collection;
  return { data: isKept(collection) ? undefined : data, error, refetch };
}

const wantsOptions = (api: Api) => ({
  queryKey: ["wants"],
  queryFn: () => read(api.wants.$get(), wantsSchema),
  staleTime: LIST_FRESH,
  ...KEPT,
});

/** The whole wantlist, newest first. */
export function useWants() {
  const { api } = useConnection();
  return useQuery({
    ...wantsOptions(api),
    refetchInterval: ({ state: { data } }) => whileCoverPending(data, 15 * SECOND),
  });
}

/** One record with its tracks. */
export function useRecord(id: number) {
  const { api } = useConnection();
  return useQuery({
    // Not kept for longer than usual: "Your copy" starts from it, and would save old values.
    queryKey: ["records", id],
    queryFn: () => read(api.records[":id"].$get({ param: { id: String(id) } }), recordPageSchema),
    staleTime: LIST_FRESH,
    refetchInterval: ({ state: { data } }) => (data?.detailsPending ? 15 * SECOND : whileCoverPending(data && [data], 5 * SECOND)),
  });
}

/**
 * Whether a form can start from what is loaded. Not from something older: saving
 * would undo what others changed since. Once open, the form stays while that ages.
 */
export function useFreshStart({ isStale }: { isStale: boolean }): boolean {
  const [ready, setReady] = useState(!isStale);
  if (!ready && !isStale) setReady(true);
  return ready;
}

/** A record to look at, not to change: until the server has sent it, or when it can't, this is what the list has of the record. */
export function useRecordPage(id: number) {
  const { data: records } = useRecords();
  const { data, error, refetch } = useRecord(id);
  const early = useMemo(() => {
    const listed = records?.find((record) => record.id === id);
    return listed && asPage(listed);
  }, [records, id]);
  return { data: data ?? early, complete: data !== undefined, error, refetch };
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

const artistPhotosOptions = (api: Api) => ({
  queryKey: ["artist-photos"],
  queryFn: () => read(api.artists.photos.$get(), artistPhotosSchema),
  staleTime: LIST_FRESH,
  ...KEPT,
});

/** The photos of the artists in the collection, by their key. A search for many takes hours, so it only looks for new ones once a minute. */
export function useArtistPhotos() {
  const { api } = useConnection();
  return useQuery({
    ...artistPhotosOptions(api),
    select: photosByArtist,
    refetchInterval: ({ state: { data } }) => (data?.searching ? MINUTE : false),
  });
}

/** Loads what the other tabs show once the collection is in, so the first visit to them doesn't wait. */
export function usePreloadTabs() {
  const { api } = useConnection();
  const queries = useQueryClient();
  const collection = useRecords();
  const loaded = collection.isSuccess && !isKept(collection);
  useEffect(() => {
    if (!loaded) return;
    void queries.prefetchQuery(wantsOptions(api));
    void queries.prefetchQuery(artistPhotosOptions(api));
  }, [loaded, api, queries]);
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
  // With the signal, a search for what was typed before ends, and the next one doesn't wait behind it.
  queryFn: ({ signal }: { signal: AbortSignal }) => read(api.lookups.$get({ query }, { init: { signal } }), lookupResultSchema),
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
    queryFn: async ({ signal }): Promise<Pressing[]> => {
      const answer = api.lookups[":source"][":album"].pressings.$get({ param: { source, album: albumId! } }, { init: { signal } });
      const pressings = await read(answer, albumPressingsSchema);
      return pressings.map((pressing) => ({ ...pressing, artist }));
    },
    enabled: enabled && albumId !== null,
    staleTime: 10 * MINUTE,
  });
}

/**
 * A change to the collection or the wantlist. It is done once it is saved: loading everything again goes on behind it.
 * `show` puts the change in what is loaded already: a form that opens before the rest is in would else start from the old values, and save those again.
 */
function useChange<Input, Result>(change: (api: Api, input: Input) => Promise<Result>, show?: (queries: QueryClient, input: Input) => void) {
  const { api } = useConnection();
  const queries = useQueryClient();
  return useMutation({
    mutationFn: (input: Input) => change(api, input),
    onSuccess: (_result, input) => afterChange(queries, show && (() => show(queries, input))),
  });
}

/** One change doesn't make the rest of a list newer. */
const sameAge = (queries: QueryClient, list: string) => ({ updatedAt: queries.getQueryState([list])?.dataUpdatedAt });

export const useAddRecord = () => useChange((api, json: AddRecord) => read(api.records.$post({ json }), z.object({ id: z.number() })));

export const useAddCopy = () =>
  useChange((api, { recordId, copy }: { recordId: number; copy: NewCopy }) =>
    done(api.records[":id"].copies.$post({ param: { id: String(recordId) }, json: copy })),
  );

export const useUpdateCopy = () =>
  useChange(
    (api, { id, fields }: { id: string; fields: CopyFields }) => done(api.copies[":id"].$put({ param: { id }, json: fields })),
    (queries, { id, fields }) => {
      const saved = copyFieldsSchema.parse(fields);
      queries.setQueryData<CollectionRecord[]>(["records"], (records) => records?.map((record) => withCopy(record, id, saved)), sameAge(queries, "records"));
      const pages = { queryKey: ["records"], predicate: ({ queryKey }: Query) => queryKey.length > 1 };
      queries.setQueriesData<RecordPage>(pages, (record) => record && withCopy(record, id, saved));
    },
  );

/** So they don't stay on the wall until the list is in again. */
const showDeleted = (queries: QueryClient, ids: string[]) =>
  queries.setQueryData<CollectionRecord[]>(["records"], (records) => records && withoutCopies(records, ids), sameAge(queries, "records"));

export const useDeleteCopy = () =>
  useChange(
    (api, id: string) => done(api.copies[":id"].$delete({ param: { id } })),
    (queries, id) => showDeleted(queries, [id]),
  );

/** Deletes whole records: every copy of them that the phone knows of. */
export function useDeleteRecords() {
  const { api } = useConnection();
  const queries = useQueryClient();
  return useMutation({
    mutationFn: async (records: CollectionRecord[]) => {
      const ids = copyIds(records);
      for (let i = 0; i < ids.length; i += DELETE_AT_ONCE) await done(api.copies.delete.$post({ json: { ids: ids.slice(i, i + DELETE_AT_ONCE) } }));
    },
    onSuccess: (_result, records) => afterChange(queries, () => showDeleted(queries, copyIds(records))),
    // Some or all can be gone already: only the answer got lost, or a later request failed.
    onError: () => afterChange(queries),
  });
}
/** Copies per request, which can't be larger than a megabyte. When one fails, trying again starts over: deleting twice is fine. */
const DELETE_AT_ONCE = 10_000;
const copyIds = (records: CollectionRecord[]) => records.flatMap(({ copies }) => copies.map(({ id }) => id));

export const useAddWant = () => useChange((api, json: FoundPressing) => done(api.wants.$post({ json })));

export const useUpdateWant = () =>
  useChange(
    (api, { id, fields }: { id: number; fields: ChangeWant }) => done(api.wants[":id"].$put({ param: { id: String(id) }, json: fields })),
    (queries, { id, fields }) => {
      const saved = wantFieldsSchema.parse(fields);
      queries.setQueryData<Want[]>(["wants"], (wants) => wants?.map((want) => (want.id === id ? { ...want, ...saved } : want)), sameAge(queries, "wants"));
    },
  );

export const useDeleteWant = () => useChange((api, id: number) => done(api.wants[":id"].$delete({ param: { id: String(id) } })));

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

/** How far that is, while `enabled`. */
export function useImport(enabled: boolean) {
  const { api } = useConnection();
  return useQuery({
    queryKey: IMPORT,
    queryFn: () => read(api.imports.discogs.$get(), discogsImportSchema),
    enabled,
    refetchInterval: ({ state: { data } }) => (data?.status === "reading" ? SECOND : false),
  });
}

/** Adds what the person saw and chose. */
export const useAddImport = () => useChange((api, json: AddImport) => read(api.imports.discogs.add.$post({ json }), importedSchema));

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
