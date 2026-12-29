import { describe, expect, it } from "vitest";
import { oneAtATime } from "../src/background.ts";

describe("a job that runs one at a time", () => {
  it("runs once more for everyone who asked meanwhile", async () => {
    let runs = 0;
    let active = 0;
    const run = oneAtATime("Test", async () => {
      expect(++active).toBe(1);
      runs++;
      await new Promise((resolve) => setTimeout(resolve, 5));
      active--;
    });
    await Promise.all([run(), run(), run()]);
    expect(runs).toBe(2);
    await run();
    expect(runs).toBe(3);
  });

  it("goes on after a failure", async () => {
    let runs = 0;
    const run = oneAtATime("Test", async () => {
      if (++runs === 1) throw new Error("no");
    });
    await run();
    await run();
    expect(runs).toBe(2);
  });
});
