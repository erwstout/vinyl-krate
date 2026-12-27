import { createHash, randomBytes } from "node:crypto";
import type { Platform } from "../src/homeAssistant/platform.ts";

/** Node in place of a phone, with storage in memory. */
export function testPlatform(overrides: Partial<Platform> = {}): Platform & { stored: Map<string, string> } {
  const stored = new Map<string, string>();
  return {
    stored,
    fetch: (url, init) => fetch(url, init),
    WebSocket,
    storage: {
      get: async (key) => stored.get(key) ?? null,
      set: async (key, value) => void stored.set(key, value),
      remove: async (key) => void stored.delete(key),
    },
    randomBytes: (count) => randomBytes(count),
    sha256: async (text) => createHash("sha256").update(text).digest("base64"),
    ...overrides,
  };
}
