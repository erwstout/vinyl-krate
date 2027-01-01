import { expect, it } from "vitest";
import { errorReason } from "../src/errors.ts";
import { SourceError } from "../src/sources/client.ts";

it("says why no address of a host could be reached", () => {
  const refused = new AggregateError([new Error("connect ECONNREFUSED ::1:443"), new Error("connect ECONNREFUSED 127.0.0.1:443")]);
  const err = new SourceError("Discogs didn't answer", null, new TypeError("fetch failed", { cause: refused }));
  expect(errorReason(err)).toBe("Discogs didn't answer (fetch failed: connect ECONNREFUSED ::1:443, connect ECONNREFUSED 127.0.0.1:443)");
});
