import { describe, expect, it } from "vitest";
import { parseAddress } from "../src/homeAssistant/address.ts";

describe("parseAddress", () => {
  it.each([
    ["ha.example.com", "https://ha.example.com"],
    [" https://HA.example.com/ ", "https://ha.example.com"],
    ["https://ha.example.com/lovelace/0?edit=1", "https://ha.example.com"],
    ["ha.example.com:8443", "https://ha.example.com:8443"],
  ])("reads %j", (typed, address) => expect(parseAddress(typed)).toBe(address));

  it.each(["", "https://", "http://ha.example.com", "ftp://ha.example.com", "my home"])("refuses %j", (typed) => {
    expect(() => parseAddress(typed)).toThrow(expect.objectContaining({ problem: "address" }));
  });
});
