import { createHash, randomUUID } from "node:crypto";
import type { IncomingMessage, Server } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { type WebSocket, WebSocketServer } from "ws";
import { createApp } from "../../server/src/app.ts";
import { INGRESS_ADDRESS } from "../../server/src/caller.ts";
import { openDatabase } from "../../server/src/db/client.ts";

type Command = { id: number; type: string; slug?: string };

/**
 * Home Assistant as far as the app uses it, with VinylKrate's real server
 * behind its ingress. Written after the source of Home Assistant 2026.12.3 and
 * its Supervisor.
 */
export async function fakeHomeAssistant() {
  const state = {
    /** The app's name in this Home Assistant. Null: not installed. */
    slug: "84edfa15_vinylkrate" as string | null,
    running: true,
    inSidebar: false,
    /** Before 2026.11 the ingress commands don't exist. */
    outdated: false,
    /** Requests Home Assistant got, as "METHOD /path". */
    requests: [] as string[],
    commands: [] as string[],
    sessions: new Set<string>(),
    refreshTokens: new Set<string>(),
    accessTokens: new Set<string>(),
  };
  const codes = new Map<string, { challenge: string; clientId: string }>();
  const ingressToken = randomUUID();
  const vinylkrate = createApp({
    database: openDatabase(":memory:"),
    assetsDir: fileURLToPath(new URL("../../server/assets", import.meta.url)),
    homeAssistant: true,
    version: "1.2.3",
  });

  const app = new Hono();
  app.use(async (c, next) => {
    state.requests.push(`${c.req.method} ${c.req.path}`);
    await next();
  });
  app.get("/auth/providers", (c) => c.json({ providers: [{ name: "Home Assistant Local", id: null, type: "homeassistant" }] }));
  app.post("/auth/token", async (c) => {
    const form = (await c.req.parseBody()) as Record<string, string>;
    const accessToken = randomUUID();
    if (form.grant_type === "refresh_token") {
      if (!state.refreshTokens.has(form.refresh_token!)) return c.json({ error: "invalid_grant" }, 400);
      state.accessTokens.add(accessToken);
      return c.json({ access_token: accessToken, token_type: "Bearer", expires_in: 1800 });
    }
    const login = codes.get(form.code!);
    codes.delete(form.code!);
    const challenge = createHash("sha256").update(form.code_verifier!).digest("base64url");
    if (!login || login.challenge !== challenge || login.clientId !== form.client_id) return c.json({ error: "invalid_grant" }, 400);
    const refreshToken = randomUUID();
    state.refreshTokens.add(refreshToken);
    state.accessTokens.add(accessToken);
    return c.json({ access_token: accessToken, token_type: "Bearer", expires_in: 1800, refresh_token: refreshToken });
  });
  app.post("/auth/revoke", async (c) => {
    state.refreshTokens.delete(String((await c.req.parseBody()).token));
    return c.body(null, 200);
  });
  app.all("/api/hassio_ingress/:token/*", async (c) => {
    const session = /(?:^|; )ingress_session=([^;]*)/.exec(c.req.header("cookie") ?? "")?.[1] ?? "";
    if (!state.sessions.has(session)) return c.text("401: Unauthorized", 401);
    if (c.req.param("token") !== ingressToken) return c.text("503: Service Unavailable", 503);
    if (!state.running) return c.text("502: Bad Gateway", 502);
    const url = new URL(c.req.url);
    url.pathname = url.pathname.replace(`/api/hassio_ingress/${ingressToken}`, "");
    const request = new Request(url, c.req.raw);
    request.headers.set("X-Remote-User-Id", "abc123");
    request.headers.set("X-Remote-User-Display-Name", "Erin");
    return vinylkrate.fetch(request, { incoming: { socket: { remoteAddress: INGRESS_ADDRESS } } as IncomingMessage });
  });

  const answer = (command: Command): { result: unknown } | { error: { code: string; message: string } } => {
    if (command.type === "get_panels") return { result: { lovelace: {}, ...(state.inSidebar && state.slug && { [state.slug]: {} }) } };
    if (state.outdated) return { error: { code: "unknown_command", message: "Unknown command." } };
    if (command.slug !== state.slug) return { error: { code: "unknown_error", message: `App ${command.slug} is not installed` } };
    if (command.type === "supervisor/ingress/info") {
      return { result: { slug: state.slug, state: state.running ? "started" : "stopped", ingress_url: `/api/hassio_ingress/${ingressToken}/` } };
    }
    const session = randomUUID();
    state.sessions.add(session);
    return { result: { session } };
  };
  const connect = (socket: WebSocket) => {
    socket.send(JSON.stringify({ type: "auth_required", ha_version: "2026.12.3" }));
    socket.once("message", (data) => {
      const { access_token } = JSON.parse(String(data)) as { access_token: string };
      if (!state.accessTokens.has(access_token)) {
        socket.send(JSON.stringify({ type: "auth_invalid", message: "Invalid access token or password" }));
        return socket.close();
      }
      socket.send(JSON.stringify({ type: "auth_ok", ha_version: "2026.12.3" }));
      socket.on("message", (data) => {
        const command = JSON.parse(String(data)) as Command;
        state.commands.push(command.type);
        const reply = answer(command);
        socket.send(JSON.stringify({ id: command.id, type: "result", success: "result" in reply, ...reply }));
      });
    });
  };

  const server = await new Promise<Server>((resolve) => {
    const s = serve({ fetch: app.fetch, port: 0, hostname: "127.0.0.1" }, () => resolve(s as Server)) as Server;
  });
  const sockets = new WebSocketServer({ server, path: "/api/websocket" });
  sockets.on("connection", connect);

  return {
    state,
    address: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    /** What the login page does once the person has logged in: returns the address it sends them to. */
    authorize(loginPage: string): URL {
      const query = new URL(loginPage).searchParams;
      const code = randomUUID();
      codes.set(code, { challenge: query.get("code_challenge")!, clientId: query.get("client_id")! });
      const back = new URL(query.get("redirect_uri")!);
      back.searchParams.set("code", code);
      back.searchParams.set("state", query.get("state")!);
      return back;
    },
    close: () => {
      sockets.close();
      server.close();
    },
  };
}
