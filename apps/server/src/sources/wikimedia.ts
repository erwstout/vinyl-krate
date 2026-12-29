import { type PhotoCredit, z } from "@vinylkrate/shared";
import { items, opt, SourceClient, type SourceOptions } from "./client.ts";

const COMMONS = "https://commons.wikimedia.org";
const WIKIDATA = "https://www.wikidata.org";
/** Wikimedia allows apps without an account a few hundred calls an hour. */
const MIN_INTERVAL_MS = 5000;
/** When that was too many after all, it says how long to wait. */
const RETRIES = 5;

/** The widths to download. Wikimedia only makes some, and these are two of them. */
const LARGE = 1280;
const SMALL = 500;

const value = opt(z.object({ value: z.coerce.string() }));
const imageAnswer = z.object({
  query: z.object({
    pages: items(
      z.object({
        imageinfo: opt(
          z.array(
            z.object({
              thumburl: opt(z.string()),
              descriptionurl: z.string(),
              extmetadata: opt(z.object({ Artist: value, LicenseShortName: value, LicenseUrl: value })),
            }),
          ),
        ),
      }),
    ),
  }),
});
const claimsAnswer = z.union([
  z.object({
    claims: z.object({ P18: opt(items(z.object({ rank: opt(z.string()), mainsnak: z.object({ datavalue: z.object({ value: z.string() }) }) }))) }),
  }),
  // How it writes "none", and that this page was deleted. Its other errors are worth another try.
  z.object({ claims: z.array(z.never()) }).transform(() => null),
  z.object({ error: z.object({ code: z.literal("no-such-entity") }) }).transform(() => null),
]);

export interface CommonsPhoto {
  /** Where to download it, large and small. The same for a photo that is small itself. */
  url: string;
  thumbUrl: string;
  credit: PhotoCredit;
}

/** Finds photos on Wikimedia Commons, which only has ones that may be kept and shown with a credit. */
export class Wikimedia {
  private readonly client: SourceClient;

  constructor(options: SourceOptions = {}) {
    this.client = new SourceClient({ name: "Wikimedia", minIntervalMs: MIN_INTERVAL_MS, ...options, retries: RETRIES, waitWhenTold: true });
  }

  /** The name of the photo Wikidata has for someone, or null. */
  async photoOf(wikidataId: string): Promise<string | null> {
    const answer = await this.get(claimsAnswer, WIKIDATA, { action: "wbgetclaims", entity: wikidataId, property: "P18" });
    const photos = (answer?.claims.P18 ?? []).filter(({ rank }) => rank !== "deprecated");
    return (photos.find(({ rank }) => rank === "preferred") ?? photos[0])?.mainsnak.datavalue.value ?? null;
  }

  /** A photo by its name on Commons. Null when it isn't there any more, or doesn't say what its license is. */
  async photo(name: string): Promise<CommonsPhoto | null> {
    const answer = await this.get(imageAnswer, COMMONS, {
      action: "query",
      redirects: "1",
      titles: `File:${name}`,
      prop: "imageinfo",
      iiprop: "url|extmetadata",
      iiurlwidth: String(LARGE),
      iiextmetadatafilter: "Artist|LicenseShortName|LicenseUrl",
      iiextmetadatalanguage: "en",
    });
    const info = answer?.query.pages[0]?.imageinfo?.[0];
    const url = info?.thumburl;
    // Photos are on several of its servers.
    if (!info || !url || !/^https:\/\/\w+\.wikimedia\.org\//.test(url) || !info.descriptionurl.startsWith(`${COMMONS}/`)) return null;
    const { Artist: author, LicenseShortName: license, LicenseUrl: licenseUrl } = info.extmetadata ?? {};
    const licenseName = textOf(license?.value);
    if (!licenseName) return null;
    return {
      url,
      thumbUrl: url.replace(`/${LARGE}px-`, `/${SMALL}px-`),
      credit: {
        author: textOf(author?.value),
        license: licenseName,
        licenseUrl: webAddress(licenseUrl?.value),
        pageUrl: info.descriptionurl,
      },
    };
  }

  private get<T extends z.ZodType>(schema: T, site: string, params: Record<string, string>): Promise<z.output<T> | null> {
    const url = new URL("/w/api.php", site);
    url.search = new URLSearchParams({ ...params, format: "json", formatversion: "2" }).toString();
    return this.client.get(url, schema);
  }
}

/** The name of the photo that a Commons page is about, or null for any other address. */
export function commonsPhotoName(address: string): string | null {
  try {
    const { host, pathname } = new URL(address);
    if (host !== new URL(COMMONS).host) return null;
    return /^\/wiki\/File:(.+)$/.exec(decodeURIComponent(pathname))?.[1]?.replaceAll("_", " ") ?? null;
  } catch {
    return null;
  }
}

/** Credits are far shorter. Anyone can write them, and taking tags out of a huge one is slow. */
const MAX_HTML = 5000;
const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** What a bit of HTML says, on one line. Commons writes credits with links in them. */
export function textOf(html: string | undefined): string | null {
  if (!html) return null;
  const text = html
    .slice(0, MAX_HTML)
    .replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, "")
    // Some templates write everything twice, once for machines.
    .replace(/<(\w+)\b[^>]*display:\s*none[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>|<\/(p|div|li|td|tr)>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&(?:#x([\da-f]{1,6})|#(\d{1,7})|(\w+));/gi, (all, hex?: string, decimal?: string, name?: string) => {
      if (name) return entities[name.toLowerCase()] ?? all;
      const code = hex ? Number.parseInt(hex, 16) : Number(decimal);
      return code <= 0x10ffff ? String.fromCodePoint(code) : all;
    })
    .replace(/\s+/g, " ")
    .trim();
  return text.length > 200 ? `${text.slice(0, 199)}…` : text || null;
}

/** An address that is safe to open, or null. Some leave the "https:" out. */
function webAddress(address: string | undefined): string | null {
  if (!address) return null;
  const url = URL.parse(address, COMMONS);
  return url && /^https?:$/.test(url.protocol) ? url.href : null;
}
