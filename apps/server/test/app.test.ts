import { describe, expect, it, vi } from "vitest";
import { INGRESS_ADDRESS } from "../src/caller.ts";
import { log } from "../src/log.ts";
import { fakeFetch, testApp } from "./helpers.ts";

/** The Node server's bindings for a call from `remoteAddress`. */
const from = (remoteAddress: string) => ({ incoming: { socket: { remoteAddress } } });
const ingress = from(INGRESS_ADDRESS);
const erin = { "X-Remote-User-Id": "abc123", "X-Remote-User-Name": "erin", "X-Remote-User-Display-Name": "Erin" };

describe("who may call", () => {
  it("knows the person Home Assistant names", async () => {
    const app = await testApp();
    const res = await app.request("/api/connection", { headers: erin }, ingress);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ version: "1.2.3", user: { id: "abc123", name: "Erin" } });
  });

  it("reads names that aren't plain ASCII", async () => {
    const app = await testApp();
    // How Node hands over the UTF-8 bytes that Home Assistant sends.
    const name = Buffer.from("Zoë 音楽").toString("latin1");
    const res = await app.request("/api/connection", { headers: { ...erin, "X-Remote-User-Display-Name": name } }, ingress);
    expect(await res.json()).toMatchObject({ user: { name: "Zoë 音楽" } });
  });

  it("accepts ingress on an IPv4-mapped address", async () => {
    const app = await testApp();
    expect((await app.request("/api/connection", { headers: erin }, from(`::ffff:${INGRESS_ADDRESS}`))).status).toBe(200);
  });

  it("refuses the same headers from anywhere else", async () => {
    const app = await testApp();
    for (const address of ["172.30.33.5", "192.168.1.20", "127.0.0.1", `::ffff:172.30.33.5`]) {
      expect((await app.request("/api/connection", { headers: erin }, from(address))).status, address).toBe(403);
    }
    // No socket at all is not ingress either.
    expect((await app.request("/api/connection", { headers: erin })).status).toBe(403);
  });

  it("refuses a call from ingress that names nobody", async () => {
    const app = await testApp();
    expect((await app.request("/api/connection", {}, ingress)).status).toBe(403);
  });

  it("needs no Home Assistant when it isn't running there", async () => {
    const app = await testApp({ homeAssistant: false });
    expect(await (await app.request("/api/connection")).json()).toMatchObject({ user: { id: "local" } });
    // A web page that points its own name at this machine.
    expect((await app.request("http://evil.example:8099/api/connection")).status).toBe(403);
  });

  it("answers health checks from anyone", async () => {
    const app = await testApp();
    const res = await app.request("/api/health", {}, from("127.0.0.1"));
    expect(await res.json()).toEqual({ status: "ok", version: "1.2.3", db: "ok" });
  });
});

describe("connection check", () => {
  const post = (body: string) => ({ method: "POST", body, headers: { ...erin, "Content-Type": "application/json" } });

  it("sends back what was written", async () => {
    const app = await testApp();
    const res = await app.request("/api/connection/echo", post('{"text":"Zoë"}'), ingress);
    expect(await res.json()).toEqual({ text: "Zoë" });
  });

  it("refuses anything else with a reason", async () => {
    const app = await testApp();
    for (const body of ['{"text":1}', "not json"]) {
      const res = await app.request("/api/connection/echo", post(body), ingress);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: expect.any(String) });
    }
    expect((await app.request("/api/connection/echo", post(JSON.stringify({ text: "a".repeat(2_000_000) })), ingress)).status).toBe(413);
  });

  it("serves the test cover, fresh each time", async () => {
    const app = await testApp();
    const res = await app.request("/api/connection/cover", { headers: erin }, ingress);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(new Uint8Array(await res.arrayBuffer()).slice(1, 4)).toEqual(new Uint8Array([0x50, 0x4e, 0x47]));
  });
});

it("answers unknown API paths with a JSON 404", async () => {
  const app = await testApp();
  const res = await app.request("/api/nope", { headers: erin }, ingress);
  expect(res.status).toBe(404);
  expect(await res.json()).toEqual({ error: "Not found" });
});

it("shows a page in Home Assistant's sidebar", async () => {
  const app = await testApp();
  const res = await app.request("/", {}, ingress);
  expect(res.headers.get("content-type")).toMatch(/text\/html/);
  expect(await res.text()).toContain("VinylKrate app on your phone");
});

it("logs why a source couldn't help, but tells the phone only that it didn't, and never logs the search", async () => {
  const warn = vi.spyOn(log, "warn").mockImplementation(() => {});
  const unreachable = new TypeError("fetch failed", { cause: new Error("getaddrinfo ENOTFOUND musicbrainz.org") });
  const app = await testApp({ homeAssistant: false, fetch: fakeFetch({ "/": unreachable }).fetch });
  const res = await app.request("http://localhost/api/lookups?q=night+ferry");
  expect(res.status).toBe(502);
  expect(await res.json()).toEqual({ error: "MusicBrainz didn't answer" });
  expect(warn.mock.calls).toEqual([["GET /api/lookups failed: MusicBrainz didn't answer (fetch failed: getaddrinfo ENOTFOUND musicbrainz.org)"]]);
  warn.mockRestore();
});
