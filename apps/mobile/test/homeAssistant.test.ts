import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApi, done } from "../src/api.ts";
import { connectionChecks } from "../src/checks.ts";
import { HomeAssistant } from "../src/homeAssistant/HomeAssistant.ts";
import { finishLogin, forgetLogin, type Login, REDIRECT_URI, revokeLogin, savedLogin, startLogin } from "../src/homeAssistant/login.ts";
import { fakeHomeAssistant } from "./fakeHomeAssistant.ts";
import { testPlatform } from "./platform.ts";

let ha: Awaited<ReturnType<typeof fakeHomeAssistant>>;
let platform: ReturnType<typeof testPlatform>;
beforeEach(async () => {
  ha = await fakeHomeAssistant();
  platform = testPlatform();
});
afterEach(() => ha.close());

const answerOf = (url: URL) => Object.fromEntries(url.searchParams) as { code: string; state: string };
const logIn = async (): Promise<Login> => finishLogin(platform, answerOf(ha.authorize(await startLogin(platform, ha.address))));
const connect = async () => new HomeAssistant(platform, await logIn());

describe("login", () => {
  it("goes through Home Assistant's page and is kept", async () => {
    const page = new URL(await startLogin(platform, ha.address));
    expect(page.pathname).toBe("/auth/authorize");
    expect(Object.fromEntries(page.searchParams)).toMatchObject({
      response_type: "code",
      client_id: "https://erwstout.github.io/vinyl-krate/",
      redirect_uri: "vinylkrate://auth",
      code_challenge: expect.stringMatching(/^[\w-]{43}$/),
      code_challenge_method: "S256",
    });
    const login = await finishLogin(platform, answerOf(ha.authorize(page.href)));
    expect(login.address).toBe(ha.address);
    expect(await savedLogin(platform)).toEqual(login);
  });

  it("refuses an answer it didn't ask for, and one that comes twice", async () => {
    await expect(finishLogin(platform, { code: "x", state: "y" })).rejects.toMatchObject({ problem: "login" });
    const answer = answerOf(ha.authorize(await startLogin(platform, ha.address)));
    await expect(finishLogin(platform, { ...answer, state: "other" })).rejects.toMatchObject({ problem: "login" });
    await finishLogin(platform, answer);
    await expect(finishLogin(platform, answer)).rejects.toMatchObject({ problem: "login" });
  });

  it("says when the address isn't Home Assistant's", async () => {
    await expect(startLogin(platform, `${ha.address}/elsewhere`)).rejects.toMatchObject({ problem: "address" });
    ha.close();
    await expect(startLogin(testPlatform({ fetch: () => Promise.reject(new TypeError("Network request failed")) }), ha.address)).rejects.toMatchObject({
      problem: "unreachable",
    });
  });

  it("is forgotten on both sides when logging out", async () => {
    const home = await connect();
    await forgetLogin(platform);
    expect(await revokeLogin(platform, home.login)).toBe(true);
    expect(await savedLogin(platform)).toBeNull();
    expect(ha.state.refreshTokens.size).toBe(0);
    await expect(home.fetch("/api/connection")).rejects.toMatchObject({ problem: "login" });
    ha.close();
    expect(await revokeLogin(platform, home.login)).toBe(false);
  });

  it("isn't read from storage that makes no sense", async () => {
    for (const text of ["", "{", '{"address":1}']) {
      platform.stored.set("home-assistant.login", text);
      expect(await savedLogin(platform)).toBeNull();
    }
  });
});

describe("requests through ingress", () => {
  it("passes every check the app's screen makes", async () => {
    const home = await connect();
    const results: string[] = [];
    for (const check of connectionChecks(home, createApi(home))) results.push(await check.run());
    expect(results).toEqual(["Server 1.2.3 knows you as Erin", "Arrived unchanged", "Got a new one by itself"]);
  });

  it("says to update a server that lacks what the app asks for", async () => {
    const home = await connect();
    await expect(done(home.fetch("/api/from-a-newer-version"))).rejects.toThrow("Update it there under Settings, Apps");
    // Something missing keeps the server's own words.
    await expect(done(home.fetch("/api/records/99"))).rejects.toThrow("This record isn't in the collection any more");
  });

  it("asks for one session, however many requests start together", async () => {
    const home = await connect();
    const answers = await Promise.all(Array.from({ length: 5 }, () => home.fetch("/api/connection")));
    expect(answers.map((a) => a.status)).toEqual([200, 200, 200, 200, 200]);
    expect(ha.state.sessions.size).toBe(1);
    // And one new session when they all find it expired.
    ha.state.sessions.clear();
    await Promise.all(Array.from({ length: 5 }, () => home.fetch("/api/connection")));
    expect(ha.state.sessions.size).toBe(1);
  });

  it("gives up when a new session isn't accepted either", async () => {
    const home = await connect();
    const add = ha.state.sessions.add;
    ha.state.sessions.add = () => ha.state.sessions;
    expect((await home.fetch("/api/connection")).status).toBe(401);
    ha.state.sessions.add = add;
    expect(ha.state.requests.filter((r) => r.includes("hassio_ingress"))).toHaveLength(2);
  });

  it("finds the app in the sidebar, whatever repository it came from", async () => {
    ha.state.slug = "0123abcd_vinylkrate";
    const home = await connect();
    await expect(home.fetch("/api/connection")).rejects.toMatchObject({ problem: "not-found" });
    ha.state.inSidebar = true;
    expect((await home.fetch("/api/connection")).status).toBe(200);
  });

  it("finds an app that was copied in by hand", async () => {
    ha.state.slug = "local_vinylkrate";
    expect((await (await connect()).fetch("/api/connection")).status).toBe(200);
  });

  it("says when Home Assistant is too old", async () => {
    ha.state.outdated = true;
    await expect((await connect()).fetch("/api/connection")).rejects.toMatchObject({ problem: "outdated" });
  });

  it("says when the server is stopped, and works again once it runs", async () => {
    const home = await connect();
    await home.fetch("/api/connection");
    ha.state.running = false;
    await expect(home.fetch("/api/connection")).rejects.toMatchObject({ problem: "stopped" });
    await expect(home.fetch("/api/connection")).rejects.toMatchObject({ problem: "stopped" });
    ha.state.running = true;
    expect((await home.fetch("/api/connection")).status).toBe(200);
  });

  it("asks for a login when Home Assistant no longer knows this one", async () => {
    const refused = vi.fn();
    const home = new HomeAssistant(platform, await logIn(), refused);
    ha.state.refreshTokens.clear();
    await expect(home.fetch("/api/connection")).rejects.toMatchObject({ problem: "login" });
    expect(refused).toHaveBeenCalledOnce();
  });

  it("gets another token when only the old one is refused, and keeps the login", async () => {
    const refused = vi.fn();
    const home = new HomeAssistant(platform, await logIn(), refused);
    await home.fetch("/api/connection");
    ha.state.accessTokens.clear();
    ha.state.sessions.clear();
    expect((await home.fetch("/api/connection")).status).toBe(200);

    // Not even a new one: asking on and on would get this address banned.
    let tried = 0;
    const { add, has } = ha.state.accessTokens;
    ha.state.accessTokens.has = () => ++tried === 0;
    ha.state.accessTokens.add = () => ha.state.accessTokens;
    ha.state.accessTokens.clear();
    ha.state.sessions.clear();
    const asked = () => ha.state.requests.filter((r) => r === "POST /auth/token").length;
    const before = asked();
    await expect(home.fetch("/api/connection")).rejects.toMatchObject({ problem: "unexpected" });
    expect(asked()).toBe(before + 1);
    await expect(home.fetch("/api/connection")).rejects.toMatchObject({ problem: "unexpected" });
    expect(asked()).toBe(before + 2);
    expect(tried).toBe(3);
    expect(refused).not.toHaveBeenCalled();
    Object.assign(ha.state.accessTokens, { add, has });
    expect((await home.fetch("/api/connection")).status).toBe(200);
  });

  it("ends a search nobody waits for any more", async () => {
    const login = await logIn();
    let reached = () => {};
    const waiting = new Promise<void>((resolve) => {
      reached = resolve;
    });
    let ended = false;
    const slow = testPlatform({
      fetch: (url, init) => {
        if (!url.includes("/api/lookups")) return fetch(url, init);
        return new Promise((_, reject) => {
          init.signal?.addEventListener("abort", () => {
            ended = true;
            reject(new Error("Aborted"));
          });
          reached();
        });
      },
    });
    const leave = new AbortController();
    const api = createApi(new HomeAssistant(slow, login));
    const answer = done(api.lookups.$get({ query: { q: "fathom" } }, { init: { signal: leave.signal } }));
    await waiting;
    leave.abort();
    await expect(answer).rejects.toThrow();
    expect(ended).toBe(true);
  });

  it("stops waiting for a socket that says nothing", async () => {
    class Silent extends EventTarget {
      close() {}
    }
    const silent = testPlatform({ timeoutMs: 200, WebSocket: Silent as unknown as typeof WebSocket });
    await expect(new HomeAssistant(silent, await logIn()).fetch("/api/connection")).rejects.toMatchObject({ problem: "unreachable" });
  });

  it("keeps the login when something else refuses, such as a ban on this address", async () => {
    const login = await logIn();
    const refused = vi.fn();
    const banned = testPlatform({ fetch: async () => new Response("403: Forbidden", { status: 403 }) });
    await expect(new HomeAssistant(banned, login, refused).fetch("/api/connection")).rejects.toMatchObject({ problem: "unexpected" });
    expect(refused).not.toHaveBeenCalled();
  });

  it("stops waiting for an answer that breaks off, and works again after", async () => {
    let stalling = true;
    const stalled = () => new Response(new ReadableStream({ start: (stream) => stream.enqueue(new TextEncoder().encode("{")) }));
    const flaky = testPlatform({ timeoutMs: 100, fetch: (url, init) => (stalling ? Promise.resolve(stalled()) : fetch(url, init)) });
    const home = new HomeAssistant(flaky, await logIn());
    await Promise.all([1, 2].map(() => expect(home.fetch("/api/connection")).rejects.toMatchObject({ problem: "unreachable" })));
    stalling = false;
    flaky.timeoutMs = 5000;
    expect((await home.fetch("/api/connection")).status).toBe(200);
  });

  it("says so when Home Assistant's commands change", async () => {
    ha.state.sessionField = "token";
    await expect((await connect()).fetch("/api/connection")).rejects.toMatchObject({ problem: "unexpected" });
  });

  it("gives images the session, and a new one after a failure", async () => {
    const home = await connect();
    const first = await home.image("/api/connection/cover");
    const load = ({ uri, headers }: typeof first) => fetch(uri, { headers });
    expect((await load(first)).headers.get("content-type")).toBe("image/png");
    ha.state.sessions.clear();
    expect((await load(first)).status).toBe(401);
    const second = await home.image("/api/connection/cover", first);
    expect((await load(second)).status).toBe(200);
    expect(second.cacheKey).toBe(first.cacheKey);
    expect(home.imageNow("/api/connection/cover")).toEqual(second);
  });

  it("finds images on the phone before there is a session, without asking Home Assistant", async () => {
    const login = await logIn();
    const before = new HomeAssistant(platform, login);
    expect(before.imageNow("/api/connection/cover")).toBeNull();
    const stored = await before.image("/api/connection/cover");

    const next = new HomeAssistant(platform, login, () => {}, before.path);
    const early = next.imageNow("/api/connection/cover")!;
    expect(early).toMatchObject({ cacheKey: stored.cacheKey, headers: {}, ingress: null });
    expect(early.uri.startsWith(login.address)).toBe(false);
    // Each picture needs its own: the phone tells them apart by it.
    expect(next.imageNow("/api/covers/a.jpg")!.uri).not.toBe(early.uri);
    // One that isn't on the phone asks again, with a session.
    const real = await next.image("/api/connection/cover", early);
    expect((await fetch(real.uri, { headers: real.headers })).status).toBe(200);
  });
});

it("has the login page tell Home Assistant where to send people", () => {
  const page = readFileSync(new URL("../../site/index.html", import.meta.url), "utf8");
  // Home Assistant stops reading after 10 kB.
  expect(page.slice(0, 10_000)).toContain(`<link rel="redirect_uri" href="${REDIRECT_URI}" />`);
});
