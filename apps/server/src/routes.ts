import {
  addImportSchema,
  addRecordSchema,
  changeWantSchema,
  type ApiErrorBody,
  copyFieldsSchema,
  deleteCopiesSchema,
  discogsTokenSchema,
  foundPressingSchema,
  lookupQuerySchema,
  newCopySchema,
  sourceIdSchemas,
  z,
} from "@vinylkrate/shared";
import { type Context, Hono } from "hono";
import type { AppOptions } from "./app.ts";
import type { Env } from "./caller.ts";
import type { Db } from "./db/client.ts";
import { lookupDeadline } from "./lookups.ts";
import type { PictureStore } from "./pictures.ts";
import { addCopy, addRecord, deleteCopies, getRecord, listRecords, updateCopy } from "./records.ts";
import { jsonBody, pathParams, queryParams } from "./validate.ts";
import { addWant, deleteWant, listWants, updateWant } from "./wantlist.ts";

const recordId = pathParams(z.object({ id: z.coerce.number().int().positive() }));
const copyId = pathParams(z.object({ id: z.uuid() }));
const albumParams = pathParams(
  z.discriminatedUnion("source", [
    z.object({ source: z.literal("discogs"), album: sourceIdSchemas.discogs }),
    z.object({ source: z.literal("musicbrainz"), album: sourceIdSchemas.musicbrainz }),
  ]),
);

/** Ends when the phone stops waiting, or hung up already. */
const whileWaiting = (c: Context) => AbortSignal.any([c.req.raw.signal, lookupDeadline()]);

/** The pressing's ID at Discogs, or null for a record from elsewhere. */
async function discogsId(db: Db, id: number): Promise<string | null> {
  const { source, sourceId } = await getRecord(db, id);
  return source === "discogs" ? sourceId : null;
}

/** The records, their copies and their covers. */
export function collectionRoutes({ database: { db }, lookups, covers, onRecordAdded }: AppOptions) {
  return (
    new Hono<Env>()
      .get("/records", async (c) => c.json(await listRecords(db)))
      .post("/records", jsonBody(addRecordSchema), async (c) => {
        const id = await addRecord(db, lookups, c.req.valid("json"));
        onRecordAdded?.();
        return c.json({ id }, 201);
      })
      .get("/records/:id", recordId, async (c) => c.json(await getRecord(db, c.req.valid("param").id)))
      .post("/records/:id/copies", recordId, jsonBody(newCopySchema), async (c) => {
        await addCopy(db, c.req.valid("param").id, c.req.valid("json"));
        return c.body(null, 204);
      })
      .get("/records/:id/discogs-cover", recordId, async (c) => {
        const id = await discogsId(db, c.req.valid("param").id);
        return c.json({ url: id && (await lookups.discogsCover(id, whileWaiting(c))) });
      })
      .put("/copies/:id", copyId, jsonBody(copyFieldsSchema), async (c) => {
        await updateCopy(db, c.req.valid("param").id, c.req.valid("json"));
        return c.body(null, 204);
      })
      .delete("/copies/:id", copyId, async (c) => {
        await deleteCopies(db, [c.req.valid("param").id]);
        return c.body(null, 204);
      })
      // By copy, not by record: one that someone else added in the meantime stays.
      .post("/copies/delete", jsonBody(deleteCopiesSchema), async (c) => {
        await deleteCopies(db, c.req.valid("json").ids);
        return c.body(null, 204);
      })
      .get("/covers/:name", (c) => storedPicture(c, covers, "cover"))
  );
}

async function storedPicture(c: Context, from: Pick<PictureStore, "read">, what: "cover" | "photo") {
  const name = c.req.param("name") ?? "";
  const picture = await from.read(name);
  if (!picture) return c.json({ error: `This ${what} isn't there any more` } satisfies ApiErrorBody, 404);
  c.header("Content-Type", name.endsWith(".png") ? "image/png" : "image/jpeg");
  // A name never gets other bytes.
  c.header("Cache-Control", "private, max-age=31536000, immutable");
  return c.body(picture);
}

/** Photos of the artists. Who they are, the phone knows from the records. */
export function artistRoutes({ database: { db }, lookups, photos }: AppOptions) {
  return (
    new Hono<Env>()
      .get("/artists/photos", async (c) => c.json(await photos.list()))
      .get("/artists/photos/:name", (c) => storedPicture(c, photos, "photo"))
      // By one of their records, which is how Discogs knows who they are.
      .get("/records/:id/discogs-artist", recordId, async (c) => {
        const id = await discogsId(db, c.req.valid("param").id);
        return c.json({ url: id && (await lookups.discogsArtistPhoto(id, whileWaiting(c))) });
      })
  );
}

/** The records someone is looking for. */
export function wantRoutes({ database: { db }, lookups, onRecordAdded }: AppOptions) {
  return new Hono<Env>()
    .get("/wants", async (c) => c.json(await listWants(db)))
    .post("/wants", jsonBody(foundPressingSchema), async (c) => {
      const id = await addWant(db, lookups, c.req.valid("json"));
      onRecordAdded?.();
      return c.json({ id }, 201);
    })
    .put("/wants/:id", recordId, jsonBody(changeWantSchema), async (c) => {
      await updateWant(db, lookups, c.req.valid("param").id, c.req.valid("json"));
      onRecordAdded?.();
      return c.body(null, 204);
    })
    .delete("/wants/:id", recordId, async (c) => {
      await deleteWant(db, c.req.valid("param").id);
      return c.body(null, 204);
    });
}

/** Searching the outside sources, and the Discogs token that needs. */
export function lookupRoutes({ lookups, importer, onTokenSaved }: AppOptions) {
  return new Hono<Env>()
    .get("/lookups", queryParams(lookupQuerySchema), async (c) => {
      const query = c.req.valid("query");
      const signal = whileWaiting(c);
      return c.json(await ("barcode" in query ? lookups.searchBarcode(query.barcode, signal) : lookups.searchText(query.q, signal)));
    })
    .get("/lookups/:source/:album/pressings", albumParams, async (c) => {
      const { source, album } = c.req.valid("param");
      return c.json(await lookups.pressings(source, album, whileWaiting(c)));
    })
    .get("/settings/discogs", async (c) => c.json(await lookups.discogsStatus()))
    .put("/settings/discogs", jsonBody(discogsTokenSchema), async (c) => {
      const status = await lookups.saveDiscogsToken(c.req.valid("json").token);
      // It can be someone else's.
      importer.forget();
      onTokenSaved?.();
      return c.json(status);
    })
    .delete("/settings/discogs", async (c) => {
      await lookups.removeDiscogsToken();
      importer.forget();
      return c.body(null, 204);
    });
}

/** Copying the owner's Discogs collection: read it, show what would happen, add it. */
export function importRoutes({ importer }: AppOptions) {
  return new Hono<Env>()
    .get("/imports/discogs", async (c) => c.json(await importer.state()))
    .post("/imports/discogs", async (c) => c.json(await importer.start()))
    .post("/imports/discogs/add", jsonBody(addImportSchema), async (c) => c.json(await importer.add(c.req.valid("json"))));
}
