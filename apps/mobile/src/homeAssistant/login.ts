import { ConnectionError, type Platform, send } from "./platform.ts";

/**
 * Who the app says it is. Home Assistant opens this page at login to check that
 * REDIRECT_URI belongs to it (apps/site), so the two have to match.
 */
export const CLIENT_ID = "https://erwstout.github.io/vinyl-krate/";
/** Where Home Assistant sends the person after the login: the app's /auth screen. */
export const REDIRECT_URI = "vinylkrate://auth";

const PENDING = "home-assistant.pending-login";
const LOGIN = "home-assistant.login";

/** A finished login, kept in the phone's encrypted storage. */
export interface Login {
  address: string;
  refreshToken: string;
}

interface PendingLogin {
  address: string;
  state: string;
  verifier: string;
}

export interface Tokens {
  accessToken: string;
  /** When the access token stops working, in Date.now() time. */
  expiresAt: number;
}

const base64Url = (base64: string) => base64.replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");

/** Random hex: 32 bytes give 64 characters, within what PKCE allows (43 to 128). */
const randomHex = (platform: Platform) => Array.from(platform.randomBytes(32), (b) => b.toString(16).padStart(2, "0")).join("");

/**
 * Starts a login and returns the page to open in the browser. The rest is saved,
 * because Android may close the app while the person is typing a two-factor code.
 */
export async function startLogin(platform: Platform, address: string): Promise<string> {
  await checkIsHomeAssistant(platform, address);
  const pending: PendingLogin = { address, state: randomHex(platform), verifier: randomHex(platform) };
  await platform.storage.set(PENDING, JSON.stringify(pending));
  const query = new URLSearchParams({
    response_type: "code",
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    state: pending.state,
    code_challenge: base64Url(await platform.sha256(pending.verifier)),
    code_challenge_method: "S256",
  });
  return `${address}/auth/authorize?${query.toString()}`;
}

/** So a typo is caught here, not on some other site's page. */
async function checkIsHomeAssistant(platform: Platform, address: string): Promise<void> {
  const res = await send(platform, `${address}/auth/providers`);
  const body = await res.json().catch(() => null);
  if (!res.ok || !Array.isArray(body?.providers)) {
    throw new ConnectionError("address", "There is no Home Assistant login at that address.");
  }
}

/** Finishes the login with what Home Assistant added to REDIRECT_URI, and saves it. */
export async function finishLogin(platform: Platform, answer: { code?: string; state?: string }): Promise<Login> {
  const saved = await platform.storage.get(PENDING);
  const pending = saved ? (JSON.parse(saved) as PendingLogin) : null;
  // Any page or app can open vinylkrate://auth. Only the login started here knows its state.
  if (!pending || !answer.code || answer.state !== pending.state) {
    throw new ConnectionError("login", "That login didn't start here or was already used. Log in again.");
  }
  await platform.storage.remove(PENDING);
  const body = await requestToken(platform, pending.address, {
    grant_type: "authorization_code",
    code: answer.code,
    code_verifier: pending.verifier,
  });
  if (typeof body.refresh_token !== "string") throw new ConnectionError("unexpected", "Home Assistant's answer to the login was incomplete.");
  const login: Login = { address: pending.address, refreshToken: body.refresh_token };
  await platform.storage.set(LOGIN, JSON.stringify(login));
  return login;
}

export async function savedLogin(platform: Platform): Promise<Login | null> {
  const saved = await platform.storage.get(LOGIN);
  return saved ? (JSON.parse(saved) as Login) : null;
}

/** A fresh access token. It lasts 30 minutes; the refresh token until 90 days without use. */
export async function refreshTokens(platform: Platform, login: Login): Promise<Tokens> {
  const body = await requestToken(platform, login.address, { grant_type: "refresh_token", refresh_token: login.refreshToken });
  // A minute early: Home Assistant counts a late token as a failed login.
  return { accessToken: body.access_token, expiresAt: Date.now() + (body.expires_in - 60) * 1000 };
}

/** Forgets the login here, and in Home Assistant if it can be reached. */
export async function logOut(platform: Platform, login: Login): Promise<void> {
  await platform.storage.remove(LOGIN);
  await send(platform, `${login.address}/auth/revoke`, form({ token: login.refreshToken })).catch(() => {});
}

const form = (fields: Record<string, string>): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams(fields).toString(),
});

async function requestToken(platform: Platform, address: string, fields: Record<string, string>) {
  const res = await send(platform, `${address}/auth/token`, form({ client_id: CLIENT_ID, ...fields }));
  if (res.status === 400 || res.status === 403) throw new ConnectionError("login", "Home Assistant no longer accepts this login. Log in again.");
  const body = (await res.json().catch(() => null)) as { access_token: string; expires_in: number; refresh_token?: string } | null;
  if (!res.ok || typeof body?.access_token !== "string" || typeof body.expires_in !== "number") {
    throw new ConnectionError("unexpected", `Home Assistant didn't answer the login as expected (${res.status}).`);
  }
  return body;
}
