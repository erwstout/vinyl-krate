import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { searchByBarcode, searchByQuery, DiscogsError } from "./client.js";

const mockResults = [{ id: 1, type: "release", title: "Kind of Blue" }];

const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

function okResponse(body: unknown) {
  return {
    ok: true,
    status: 200,
    json: async () => body,
  };
}

beforeEach(() => {
  mockFetch.mockResolvedValue(
    okResponse({
      results: mockResults,
      pagination: { items: 1, pages: 1, page: 1 },
    }),
  );
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("searchByBarcode", () => {
  it("strips spaces and dashes from a raw barcode before querying", async () => {
    await searchByBarcode("0 731454-217521");
    const url = mockFetch.mock.calls[0][0] as string;
    expect(url).toContain("barcode=0731454217521");
    expect(url).not.toMatch(/[^A-Za-z0-9=&?:/._%-]/);
  });

  it("queries the Discogs database search endpoint", async () => {
    await searchByBarcode("1234567890123");
    const url = mockFetch.mock.calls[0][0] as string;
    expect(url).toContain("/database/search");
    expect(url).toContain("type=release");
  });

  it("returns the results array from the response", async () => {
    const results = await searchByBarcode("1234567890123");
    expect(results).toHaveLength(1);
    expect(results[0].title).toBe("Kind of Blue");
  });
});

describe("searchByQuery", () => {
  it("URL-encodes the search query", async () => {
    await searchByQuery("miles davis kind of blue");
    const url = mockFetch.mock.calls[0][0] as string;
    expect(url).toContain("q=miles%20davis%20kind%20of%20blue");
  });
});

describe("DiscogsError", () => {
  it("surfaces a 429 rate-limit response as a DiscogsError", async () => {
    mockFetch.mockResolvedValueOnce({ ok: false, status: 429 });
    await expect(searchByBarcode("1234567890123")).rejects.toThrow(DiscogsError);
  });

  it("surfaces a non-ok upstream response as a DiscogsError", async () => {
    mockFetch.mockResolvedValueOnce({ ok: false, status: 404 });
    await expect(searchByBarcode("1234567890123")).rejects.toThrow(DiscogsError);
  });
});
