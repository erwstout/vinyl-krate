import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  type AddRecord,
  type Album,
  albumPressingsSchema,
  type CollectionRecord,
  type CopyFields,
  discogsStatusSchema,
  liveCoverSchema,
  lookupResultSchema,
  type NewCopy,
  type Pressing,
  recordPageSchema,
  recordsSchema,
  z,
} from "@vinylkrate/shared";
import { type Api, done, read } from "./api.ts";
import { MINUTE, SECOND } from "./time.ts";
import { useConnection } from "./Session.tsx";

/** How long to keep asking whether the cover of a new record is there. */
const COVER_WAIT = 2 * MINUTE;

/** While the server looks for the cover of a new record, asks again every few seconds. */
const whileCoverPending = (records: CollectionRecord[] | undefined) =>
  records?.some(({ coverPending, copies }) => coverPending && copies.some((copy) => Date.now() - Date.parse(copy.addedAt) < COVER_WAIT)) ? 5 * SECOND : false;

/** The whole collection. */
export function useRecords() {
  const { api } = useConnection();
  return useQuery({
    queryKey: ["records"],
    queryFn: () => read(api.records.$get(), recordsSchema),
    refetchInterval: ({ state: { data } }) => whileCoverPending(data),
  });
}

/** One record with its tracks. */
export function useRecord(id: number) {
  const { api } = useConnection();
  return useQuery({
    queryKey: ["records", id],
    queryFn: () => read(api.records[":id"].$get({ param: { id: String(id) } }), recordPageSchema),
    refetchInterval: ({ state: { data } }) => whileCoverPending(data && [data]),
  });
}

/** The address of Discogs' own cover, for a record that has none. */
export function useDiscogsCover(id: number, enabled: boolean) {
  const { api } = useConnection();
  return useQuery({
    queryKey: ["records", id, "discogs-cover"],
    queryFn: () => read(api.records[":id"]["discogs-cover"].$get({ param: { id: String(id) } }), liveCoverSchema),
    enabled,
    staleTime: 60 * MINUTE,
  });
}

export type LookupQuery = { q: string } | { barcode: string };

export const lookupOptions = (api: Api, query: LookupQuery) => ({
  queryKey: ["lookup", query],
  queryFn: () => read(api.lookups.$get({ query }), lookupResultSchema),
  staleTime: 10 * MINUTE,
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

/** A change to the collection, which loads it again after. */
function useCollectionChange<Input, Result>(change: (api: Api, input: Input) => Promise<Result>) {
  const { api } = useConnection();
  const queries = useQueryClient();
  return useMutation({
    mutationFn: (input: Input) => change(api, input),
    onSuccess: () => queries.invalidateQueries({ queryKey: ["records"] }),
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
    onSuccess: () => Promise.all(["discogs", "lookup", "pressings"].map((key) => queries.invalidateQueries({ queryKey: [key] }))),
  });
}
