import type { HttpBindings } from "@hono/node-server";
import type { ApiErrorBody, Connection } from "@vinylkrate/shared";
import type { MiddlewareHandler } from "hono";

/** The Node server's bindings. Absent under app.request (tests), hence Partial. */
export type Env = { Bindings: Partial<HttpBindings>; Variables: { user: Connection["user"] } };

/** Home Assistant's ingress always calls from here: https://developers.home-assistant.io/docs/apps/presentation#ingress */
export const INGRESS_ADDRESS = "172.30.32.2";

/** This machine's own names. A web page can point any other name at it to get around the browser's rules (DNS rebinding). */
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** Drops the IPv4-mapped prefix (::ffff:172.30.32.2 → 172.30.32.2). */
const plainAddress = (address: string | undefined) => address?.replace(/^::ffff:(?=\d+\.)/i, "");

/** Home Assistant sends names as UTF-8 bytes; Node reads header bytes as Latin-1. */
const utf8 = (header: string) => Buffer.from(header, "latin1").toString("utf8");

/**
 * Finds out who is calling. In Home Assistant that is the logged-in person it
 * names in its headers. Those only count from ingress itself: other apps share
 * the network and could send the same headers.
 *
 * Never answers 401: to the phone app that means "the ingress session has
 * expired", which only Home Assistant says.
 */
export function identifyCaller(homeAssistant: boolean): MiddlewareHandler<Env> {
  return async (c, next) => {
    if (!homeAssistant) {
      if (!LOCAL_HOSTS.has(new URL(c.req.url).hostname)) {
        return c.json({ error: "Without Home Assistant, VinylKrate only answers on localhost" } satisfies ApiErrorBody, 403);
      }
      c.set("user", { id: "local", name: "Local developer" });
      return next();
    }
    const id = c.req.header("x-remote-user-id");
    if (plainAddress(c.env?.incoming?.socket.remoteAddress) !== INGRESS_ADDRESS || !id) {
      return c.json({ error: "VinylKrate only answers through Home Assistant" } satisfies ApiErrorBody, 403);
    }
    const name = c.req.header("x-remote-user-display-name") ?? c.req.header("x-remote-user-name");
    c.set("user", { id, name: name ? utf8(name) : "Unnamed" });
    return next();
  };
}
