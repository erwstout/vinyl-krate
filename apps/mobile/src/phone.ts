import { fetch } from "expo/fetch";
import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import type { Platform } from "./homeAssistant/platform.ts";

/** The phone's own versions of what the connection code needs. */
export const phone: Platform = {
  // Expo's fetch leaves the Cookie header alone with credentials "omit".
  fetch: (url, init) => fetch(url, init as Parameters<typeof fetch>[1]) as unknown as Promise<Response>,
  WebSocket,
  storage: {
    get: (key) => SecureStore.getItemAsync(key),
    set: (key, value) => SecureStore.setItemAsync(key, value),
    remove: (key) => SecureStore.deleteItemAsync(key),
  },
  randomBytes: (count) => Crypto.getRandomBytes(count),
  sha256: (text) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, text, { encoding: Crypto.CryptoEncoding.BASE64 }),
};
