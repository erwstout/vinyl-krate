import { describe, expect, it } from "vitest";
import { DrizzleQueryError } from "drizzle-orm";
import { logOptions, parseLogLevel } from "../src/log.ts";

describe("parseLogLevel", () => {
  it("reads pino levels, any case", () => {
    expect(parseLogLevel("debug")).toBe("debug");
    expect(parseLogLevel(" WARN ")).toBe("warn");
    expect(parseLogLevel("silent")).toBe("silent");
  });
  it("defaults to info", () => {
    expect(parseLogLevel(undefined)).toBe("info");
    expect(parseLogLevel("loud")).toBe("info");
    expect(parseLogLevel("toString")).toBe("info");
  });
});

it("says which query failed, without its values", () => {
  const line = JSON.stringify(
    logOptions.serializers.err(new DrizzleQueryError("insert into settings values (?)", ["secret-token"], new Error("disk is full"))),
  );
  expect(line).toContain("insert into settings");
  expect(line).toContain("disk is full");
  expect(line).not.toContain("secret-token");
});
