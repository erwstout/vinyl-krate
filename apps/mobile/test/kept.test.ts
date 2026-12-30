import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { type CollectionRecord, emptyCopy } from "@vinylkrate/shared";
import { testRecord, testWant } from "@vinylkrate/shared/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isKept, keepLists, type KeptText, readKept, showKept } from "../src/kept.ts";

const ADDRESS = "https://home.example.com";
const PATH = "/api/hassio_ingress/abc/";
const copy = { ...emptyCopy, id: "1", addedAt: "2026-01-01T00:00:00Z" };
const records: CollectionRecord[] = [testRecord(1, { copies: [copy] }), testRecord(2, { copies: [copy] })];
const wants = [testWant(3)];

let text: string | null;
const file: KeptText = {
  read: async () => text,
  write: vi.fn((next: string) => {
    text = next;
  }),
  remove: () => {
    text = null;
  },
};
const client = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
const about = () => ({ address: ADDRESS, path: PATH });

beforeEach(() => {
  text = null;
  vi.mocked(file.write).mockClear();
  vi.useFakeTimers();
});
afterEach(() => void vi.useRealTimers());

describe("what was on screen the last time", () => {
  it("is there at the next start, and loads again right away", async () => {
    const before = client();
    keepLists(before, file, about);
    before.setQueryData(["records"], records);
    before.setQueryData(["wants"], wants);
    before.setQueryData(["records", 1], { not: "a list" });
    vi.runAllTimers();
    expect(file.write).toHaveBeenCalledTimes(1);

    const kept = (await readKept(file, ADDRESS))!;
    expect(kept.path).toBe(PATH);
    const after = client();
    showKept(after, kept);
    expect(after.getQueryData(["records"])).toEqual(records);
    expect(after.getQueryData(["wants"])).toEqual(wants);
    expect(after.getQueryData(["artist-photos"])).toBeUndefined();
    // Also for a tab that is opened later.
    vi.advanceTimersByTime(3_600_000);
    expect(after.getQueryData(["wants"])).toEqual(wants);

    const newer = [...records, testRecord(4, { copies: [copy] })];
    const queryFn = vi.fn(async () => newer);
    const observer = new QueryObserver(after, { queryKey: ["records"], queryFn, staleTime: 60_000 });
    expect(isKept(observer.getCurrentResult())).toBe(true);
    const stop = observer.subscribe(() => {});
    await vi.runAllTimersAsync();
    expect(queryFn).toHaveBeenCalledTimes(1);
    expect(observer.getCurrentResult().data).toEqual(newer);
    expect(isKept(observer.getCurrentResult())).toBe(false);
    stop();
  });

  it("isn't written again when the server sends the same", () => {
    const queries = client();
    queries.setQueryData(["records"], records);
    keepLists(queries, file, about);
    queries.setQueryData(["records"], structuredClone(records));
    vi.runAllTimers();
    expect(file.write).not.toHaveBeenCalled();
  });

  it("is nothing from another Home Assistant, or that can't be read", async () => {
    expect(await readKept(file, ADDRESS)).toBeNull();
    text = '{"address":"https://home.exam';
    expect(await readKept(file, ADDRESS)).toBeNull();
    text = JSON.stringify({ address: ADDRESS, path: PATH, lists: { records } });
    expect(await readKept(file, "https://other.example.com")).toBeNull();
    // One list of an older app doesn't take the others with it.
    text = JSON.stringify({ address: ADDRESS, path: PATH, lists: { records: [{ id: "old" }], wants } });
    expect((await readKept(file, ADDRESS))?.lists).toEqual({ wants });
  });

  it("isn't written after logging out, or while the phone is full", () => {
    const queries = client();
    const stop = keepLists(queries, file, about);
    queries.setQueryData(["records"], records);
    stop();
    vi.runAllTimers();
    expect(file.write).not.toHaveBeenCalled();
    vi.mocked(file.write).mockImplementationOnce(() => {
      throw new Error("No space left");
    });
    keepLists(queries, file, about);
    queries.setQueryData(["records"], [...records]);
    queries.setQueryData(["wants"], wants);
    expect(() => vi.runAllTimers()).not.toThrow();
  });
});
