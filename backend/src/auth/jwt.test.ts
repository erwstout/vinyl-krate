import { describe, it, expect } from "vitest";
import { signSession, verifySession } from "./jwt.js";

describe("signSession / verifySession", () => {
  it("round-trips a valid session payload", () => {
    const token = signSession({ uid: 42, username: "alice" });
    expect(verifySession(token)).toEqual({ uid: 42, username: "alice" });
  });

  it("produces a non-empty JWT string", () => {
    const token = signSession({ uid: 1, username: "test" });
    expect(typeof token).toBe("string");
    // JWTs have three dot-separated segments
    expect(token.split(".")).toHaveLength(3);
  });

  it("returns null for a tampered signature", () => {
    const token = signSession({ uid: 1, username: "alice" });
    const tampered = token.slice(0, -10) + "XXXXXXXXXX";
    expect(verifySession(tampered)).toBeNull();
  });

  it("returns null for an empty string", () => {
    expect(verifySession("")).toBeNull();
  });

  it("returns null for an arbitrary non-JWT string", () => {
    expect(verifySession("not.a.jwt")).toBeNull();
  });

  it("preserves numeric uid through serialization", () => {
    const token = signSession({ uid: 99, username: "bob" });
    const session = verifySession(token);
    expect(session?.uid).toBe(99);
  });
});
