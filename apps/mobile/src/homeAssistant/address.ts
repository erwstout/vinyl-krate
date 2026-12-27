import { ConnectionError } from "./platform.ts";

/** Turns what someone types ("ha.example.com") into Home Assistant's address ("https://ha.example.com"). */
export function parseAddress(typed: string): string {
  const text = typed.trim();
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    throw new ConnectionError("address", "That isn't a web address. It looks like https://home.example.com.");
  }
  // The login and the session would cross the internet readable.
  if (url.protocol !== "https:") throw new ConnectionError("address", "Use the address that starts with https://.");
  if (!url.hostname || /\s/.test(text)) throw new ConnectionError("address", "Enter your Home Assistant address.");
  // Home Assistant always lives at the root, so a copied page address works too.
  return `https://${url.host}`;
}
