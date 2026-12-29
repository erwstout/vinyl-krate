import type { LookupResult } from "@vinylkrate/shared";
import { describe, expect, it, vi } from "vitest";
import { Lookups } from "../src/lookups.ts";
import { USER_AGENT } from "../src/sources/client.ts";
import { MusicBrainz } from "../src/sources/musicbrainz.ts";
import { discogsHit, discogsRelease, musicBrainzRelease } from "./fixtures.ts";
import { fakeFetch, testDatabase } from "./helpers.ts";

const TOKEN = "abcdefghijklmnopqrstuvwxyz";
const identity = { "/oauth/identity": { id: 1, username: "erin" } };
type Answers = Parameters<typeof fakeFetch>[0];

async function lookupsWith(answers: Answers, token = true) {
  const { fetch, calls } = fakeFetch({ ...identity, ...answers });
  const lookups = new Lookups((await testDatabase()).db, { fetch, minIntervalMs: 0 });
  if (token) await lookups.saveDiscogsToken(TOKEN);
  calls.length = 0;
  return { lookups, calls };
}
const titles = (result: LookupResult) => result.albums.map((a) => a.title);
const busy = () => new Response("busy", { status: 503 });

describe("the Discogs token", () => {
  it("is only saved when Discogs accepts it, and never shown", async () => {
    const { lookups } = await lookupsWith({ "/oauth/identity": new Response("", { status: 401 }) }, false);
    await expect(lookups.saveDiscogsToken(TOKEN)).rejects.toMatchObject({ status: 400 });
    expect(await lookups.discogsStatus()).toEqual({ username: null });

    const other = await lookupsWith({});
    expect(await other.lookups.discogsStatus()).toEqual({ username: "erin" });
    await other.lookups.removeDiscogsToken();
    expect(await other.lookups.discogsStatus()).toEqual({ username: null });
  });

  it("is checked within the time the phone waits", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    await lookupsWith({});
    expect(timeout).toHaveBeenCalled();
    expect(Math.max(...timeout.mock.calls.map(([ms]) => ms))).toBeLessThan(15_000);
    timeout.mockRestore();
  });

  it("goes to Discogs and nowhere else", async () => {
    const { lookups, calls } = await lookupsWith({});
    await lookups.searchText("night ferry");
    expect(new Set(calls.map((c) => c.url.host))).toEqual(new Set(["api.discogs.com", "musicbrainz.org"]));
    for (const { url, headers } of calls) {
      expect(headers.get("authorization")).toBe(url.host === "api.discogs.com" ? `Discogs token=${TOKEN}` : null);
      expect(headers.get("user-agent")).toBe(USER_AGENT);
      expect(url.href).not.toContain(TOKEN);
    }
  });
});

describe("searching", () => {
  it("reads Discogs' results and puts pressings of one album together", async () => {
    const { lookups } = await lookupsWith({
      "/database/search": {
        results: [discogsHit, { ...discogsHit, id: 901, master_id: 0, title: "Bay - Other" }, { ...discogsHit, id: 902, year: "2014" }, { id: "broken" }],
      },
    });
    const result = await lookups.searchText("night ferry");
    expect(result).toMatchObject({ source: "discogs", problem: null });
    expect(result.albums.map((a) => [a.artist, a.title, a.albumId, a.pressings.map((p) => p.sourceId)])).toEqual([
      ["Marla Quist", "Night Ferry - Live", "70", ["900", "902"]],
      ["Bay", "Other", null, ["901"]],
    ]);
    expect(result.albums[0]?.pressings[0]).toEqual({
      source: "discogs",
      sourceId: "900",
      albumId: "70",
      title: "Night Ferry - Live",
      artist: "Marla Quist",
      label: "Fathom",
      catalogNumber: "FTH-1021",
      year: 1974,
      country: "UK",
      format: "LP, Album, Pink",
      barcodes: ["5012345678900"],
      thumb: "https://i.discogs.com/small.jpeg",
      cover: "https://i.discogs.com/large.jpeg",
    });
  });

  it("looks for catalog numbers by themselves first", async () => {
    const { lookups, calls } = await lookupsWith({
      "catno=FTH-1021": { results: [discogsHit] },
      "q=FTH-1021": { results: [{ ...discogsHit, id: 905, master_id: 71, title: "Bay - Loose match" }, discogsHit] },
    });
    expect(titles(await lookups.searchText("FTH-1021"))).toEqual(["Night Ferry - Live", "Loose match"]);
    calls.length = 0;
    await lookups.searchText("night ferry");
    expect(calls.some((c) => c.url.searchParams.has("catno"))).toBe(false);
  });

  it("tries a scanned US barcode in both forms", async () => {
    const { lookups } = await lookupsWith({ "barcode=720642442517": { results: [discogsHit] } });
    expect(titles(await lookups.searchBarcode("0720642442517"))).toEqual(["Night Ferry - Live"]);
  });

  it.each<[string, Answers, boolean, string | null]>([
    ["there is no token", {}, false, "Add your Discogs token in Settings to search Discogs too."],
    ["Discogs has nothing", { "/database/search": { results: [] } }, true, null],
    ["Discogs is down", { "api.discogs.com/database": new Error("no route") }, true, "Discogs didn't answer"],
    ["the token was withdrawn", { "/database/search": new Response("", { status: 401 }) }, true, "Discogs doesn't accept your token. Check it in Settings."],
    ["Discogs is busy", { "/database/search": new Response("", { status: 429 }) }, true, "Discogs is too busy right now. Try again in a minute."],
  ])("uses MusicBrainz when %s", async (_why, answers, token, problem) => {
    const { lookups } = await lookupsWith({ ...answers, "musicbrainz.org/ws/2/release": { releases: [musicBrainzRelease] } }, token);
    expect(await lookups.searchText("glasshouse")).toMatchObject({ source: "musicbrainz", problem, albums: [{ title: "Glasshouse" }] });
  });

  it("keeps what the search by number found when the other one fails", async () => {
    const { lookups } = await lookupsWith({ "catno=": { results: [discogsHit] }, "/database/search": new Response("", { status: 500 }) });
    expect(await lookups.searchText("FTH-1021")).toMatchObject({
      source: "discogs",
      albums: [{ albumId: "70" }],
      problem: "Discogs answered with an error (500)",
    });
    const nothing = await lookupsWith({ "catno=": { results: [] }, "/database/search": new Response("", { status: 500 }) });
    expect(await nothing.lookups.searchText("FTH-1021")).toMatchObject({ albums: [], problem: "Discogs answered with an error (500)" });
  });

  it("says so when both are down, or when only half of the search worked", async () => {
    const down = { "musicbrainz.org": new Error("no route") };
    await expect((await lookupsWith(down, false)).lookups.searchText("x y")).rejects.toMatchObject({ status: 502, message: "MusicBrainz didn't answer" });
    const { lookups } = await lookupsWith({ ...down, "/database/search": { results: [] } });
    expect(await lookups.searchText("x y")).toEqual({ source: "discogs", albums: [], problem: "MusicBrainz didn't answer" });
  });
});

describe("a source that is slow or odd", () => {
  it("stops waiting in time, and leaves the queue", async () => {
    const { fetch, calls } = fakeFetch({ "/release": { releases: [musicBrainzRelease] } });
    const mb = new MusicBrainz({ fetch, minIntervalMs: 100 });
    const background = [mb.searchText("one"), mb.searchText("two")];
    const waiting = mb.searchText("three", AbortSignal.timeout(5000));
    await expect(mb.searchText("four", AbortSignal.timeout(20))).rejects.toThrow("too busy");
    await Promise.all([...background, waiting]);
    const asked = calls.map(({ url }) => /one|two|three|four/.exec(url.href)?.[0]);
    // Whoever waits goes before the search for covers.
    expect(asked).toEqual(["one", "three", "two"]);
  });

  it("isn't held up when the clock is set back", async () => {
    const { fetch } = fakeFetch({ "/release": { releases: [musicBrainzRelease] } });
    const mb = new MusicBrainz({ fetch, minIntervalMs: 1 });
    await mb.searchText("one");
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() - 3_600_000);
    expect(await mb.searchText("two", AbortSignal.timeout(1000))).toHaveLength(1);
    clock.mockRestore();
  });

  it("doesn't take an answer it can't read for an empty one", async () => {
    const { lookups } = await lookupsWith({ "/database/search": { message: "maintenance" }, "musicbrainz.org/ws/2/release": { releases: [] } });
    expect(await lookups.searchText("glasshouse")).toMatchObject({ albums: [], problem: "Discogs sent something VinylKrate can't read" });
  });
});

describe("MusicBrainz", () => {
  const musicBrainz = (answers: Answers) => {
    const { fetch, calls } = fakeFetch(answers);
    return { mb: new MusicBrainz({ fetch, minIntervalMs: 0 }), calls };
  };

  it("keeps what someone types out of the search language", async () => {
    const { mb, calls } = musicBrainz({ "/release": { releases: [] } });
    await mb.searchText('what?" OR artist:(x) \\ & 7');
    expect(calls[0]?.url.searchParams.get("query")).toBe(
      '(("what?" AND "OR" AND "artist:(x)" AND "7") OR catno:"what?  OR artist:(x)   & 7") AND format:*vinyl',
    );
  });

  it("tries again when it is busy, a few times", async () => {
    let calls = 0;
    const { mb } = musicBrainz({ "/release": () => (++calls < 3 ? busy() : { releases: [musicBrainzRelease] }) });
    expect(await mb.searchText("glasshouse")).toHaveLength(1);
    const still = musicBrainz({ "/release": busy() });
    await expect(still.mb.searchText("glasshouse")).rejects.toThrow("too busy");
    expect(still.calls).toHaveLength(6);
  });

  it("reads a pressing, leaving out a box set's CDs", async () => {
    const { mb } = musicBrainz({ "/release/": musicBrainzRelease });
    expect(await mb.release(musicBrainzRelease.id)).toMatchObject({
      artist: "Ines Moreau & Ohm Choir",
      label: "Kelp",
      catalogNumber: null,
      year: 2019,
      format: 'CD, 2 × 12" Vinyl, clear vinyl',
      genres: ["Folk jazz", "Jazz"],
      tracks: [
        { position: "A1", title: "Pane", duration: "1:01" },
        { position: "C1", title: "Frame", duration: "" },
      ],
    });
  });
});

describe("a Discogs pressing", () => {
  it("is read with its tracks and details", async () => {
    const { lookups } = await lookupsWith({ "/releases/900": discogsRelease });
    expect(await lookups.release("discogs", "900")).toEqual({
      source: "discogs",
      sourceId: "900",
      albumId: "70",
      title: "Night Ferry",
      artist: "Marla Quist & The Bay Ensemble",
      label: "Fathom",
      catalogNumber: "FTH-1021",
      year: 1974,
      country: "UK",
      format: "2 discs, LP, Album, Pink",
      genres: ["Folk"],
      barcodes: ["5012345678900"],
      tracks: [
        { position: "A1", title: "Harbour Lights", duration: "4:12" },
        { position: "", title: "Suite", duration: "" },
        { position: "A2.a", title: "Dawn", duration: "" },
      ],
      details: [
        { label: "Matrix, Side A", value: "FTH 1021 A-1" },
        { label: "Producer", value: "Theo Lund" },
      ],
    });
    expect(await lookups.discogsCover("900")).toBe("https://i.discogs.com/front.jpeg");
    await expect(lookups.release("discogs", "1")).rejects.toMatchObject({ status: 404 });
  });
});
