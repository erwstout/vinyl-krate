import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApi } from "../src/api.ts";
import { connectionChecks } from "../src/checks.ts";
import { HomeAssistant } from "../src/homeAssistant/HomeAssistant.ts";
import { finishLogin, type Login, REDIRECT_URI, savedLogin, startLogin } from "../src/homeAssistant/login.ts";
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
    await home.logOut();
    expect(await savedLogin(platform)).toBeNull();
    expect(ha.state.refreshTokens.size).toBe(0);
    await expect(home.fetch("/api/connection")).rejects.toMatchObject({ problem: "login" });
  });
});

describe("requests through ingress", () => {
  it("passes every check the app's screen makes", async () => {
    const home = await connect();
    const results: string[] = [];
    for (const check of connectionChecks(home, createApi(home))) results.push(await check.run());
    expect(results).toEqual(["Server 1.2.3 knows you as Erin", "Arrived unchanged", "Got a new one by itself"]);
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
    const home = await connect();
    ha.state.refreshTokens.clear();
    await expect(home.fetch("/api/connection")).rejects.toMatchObject({ problem: "login" });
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
  });
});

it("has the login page tell Home Assistant where to send people", () => {
  const page = readFileSync(new URL("../../site/index.html", import.meta.url), "utf8");
  // Home Assistant stops reading after 10 kB.
  expect(page.slice(0, 10_000)).toContain(`<link rel="redirect_uri" href="${REDIRECT_URI}" />`);
});
