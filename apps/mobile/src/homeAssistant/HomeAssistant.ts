import { type Ingress, openIngress } from "./ingress.ts";
import { type Login, refreshTokens, type Tokens } from "./login.ts";
import { ConnectionError, type Platform, send } from "./platform.ts";
import { TokenRefused, withSocket } from "./socket.ts";

/** Sends requests to VinylKrate's server through Home Assistant, as the person who logged in. */
export class HomeAssistant {
  readonly login: Login;
  private readonly platform: Platform;
  private readonly onRefused: () => void;
  private tokens: Tokens | null = null;
  private ingress: Ingress | null = null;
  /** The session being asked for, shared by every request that needs one. */
  private opening: Promise<Ingress> | null = null;
  /** The way to the server, also from before there is a session. */
  path: string | null;

  /** `onRefused`: Home Assistant doesn't accept this login any more, so only a new one helps. `path`: the way to the server the last time. */
  constructor(platform: Platform, login: Login, onRefused: () => void = () => {}, path: string | null = null) {
    this.platform = platform;
    this.login = login;
    this.onRefused = onRefused;
    this.path = path;
  }

  /** Like fetch, with a path on VinylKrate's server ("/api/health"). Renews an expired session once. */
  async fetch(path: string, init: RequestInit = {}): Promise<Response> {
    let ingress = await this.open();
    let res = await this.sendThrough(ingress, path, init);
    // Only Home Assistant answers 401: the session expired, or Home Assistant restarted.
    if (res.status === 401) {
      ingress = await this.open(ingress);
      res = await this.sendThrough(ingress, path, init);
    }
    // Home Assistant's own answers when it can't reach the server. VinylKrate's have a JSON body.
    if ([502, 503, 504].includes(res.status) && !res.headers.get("content-type")?.includes("json")) {
      // Reinstalling gives the server a new address, so look it up again next time.
      this.ingress = null;
      throw new ConnectionError("stopped", "Home Assistant can't reach VinylKrate. Check that it is running under Settings, Apps.");
    }
    return res;
  }

  /** What an image needs to load from VinylKrate's server. After an error, ask again with the one that `failed`. */
  async image(path: string, failed?: ImageRequest): Promise<ImageRequest> {
    return this.imageThrough(await this.open(failed?.ingress ?? undefined), path);
  }

  /**
   * The same without waiting, so a picture can be there from the first frame.
   * Before there is a session it only finds what is on the phone, and fails
   * for the rest. Null when not even the way to the server is known.
   */
  imageNow(path: string): ImageRequest | null {
    if (this.ingress) return this.imageThrough(this.ingress, path);
    if (this.path === null) return null;
    const known = joined(this.path, path);
    return { uri: `${NOWHERE}${known}`, headers: {}, cacheKey: `${this.login.address}${known}`, ingress: null };
  }

  private imageThrough(ingress: Ingress, path: string): ImageRequest {
    // The cookie changes; the picture behind the path doesn't.
    return { uri: this.url(ingress, path), headers: { Cookie: cookie(ingress) }, cacheKey: this.url(ingress, path), ingress };
  }

  /** For the connection check: makes the session one that Home Assistant doesn't know, like an expired one. */
  spoilSession(): void {
    if (this.ingress) this.ingress = { ...this.ingress, session: "expired" };
  }

  /** The current session, or a new one if there is none or the current one is `expired`. */
  private async open(expired?: Ingress): Promise<Ingress> {
    if (this.ingress && this.ingress !== expired) return this.ingress;
    this.opening ??= this.openNew()
      .catch((err: unknown) => {
        if (err instanceof ConnectionError && err.problem === "login") this.onRefused();
        throw err;
      })
      .finally(() => {
        this.opening = null;
      });
    return this.opening;
  }

  private async openNew(): Promise<Ingress> {
    const kept = this.tokens && this.tokens.expiresAt > Date.now() ? this.tokens : null;
    try {
      this.ingress = await this.openWith(kept ?? (await this.newTokens()));
    } catch (err) {
      // An older token can have ended early, such as when a clock was set. A new one that is refused won't get better: Home Assistant counts those.
      if (!kept || !(err instanceof TokenRefused)) throw err;
      this.ingress = await this.openWith(await this.newTokens());
    }
    this.path = this.ingress.path;
    return this.ingress;
  }

  private async newTokens(): Promise<Tokens> {
    this.tokens = await refreshTokens(this.platform, this.login);
    return this.tokens;
  }

  private async openWith({ accessToken }: Tokens): Promise<Ingress> {
    try {
      return await withSocket(this.platform, this.login.address, accessToken, openIngress);
    } catch (err) {
      // Never tried again: each refusal counts.
      if (err instanceof TokenRefused) this.tokens = null;
      throw err;
    }
  }

  private sendThrough(ingress: Ingress, path: string, init: RequestInit): Promise<Response> {
    const headers = new Headers(init.headers);
    headers.set("Cookie", cookie(ingress));
    return send(this.platform, this.url(ingress, path), { ...init, headers });
  }

  private url(ingress: Ingress, path: string): string {
    return `${this.login.address}${joined(ingress.path, path)}`;
  }
}

/** `base` ends in a slash. */
const joined = (base: string, path: string) => `${base}${path.replace(/^\//, "")}`;

/** Nothing listens here on a phone, so a picture that isn't stored fails at once, without asking Home Assistant for it without a session. */
const NOWHERE = "http://127.0.0.1:9";

export interface ImageRequest {
  uri: string;
  headers: Record<string, string>;
  cacheKey: string;
  /** Null: from before there was a session. */
  ingress: Ingress | null;
}

const cookie = (ingress: Ingress) => `ingress_session=${ingress.session}`;
