import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.ts";

describe("loadConfig", () => {
  it("only listens beyond this machine in Home Assistant, because it has no login of its own", () => {
    expect(loadConfig({}).host).toBe("127.0.0.1");
    expect(loadConfig({ VINYLKRATE_HOME_ASSISTANT: "1" }).host).toBe("0.0.0.0");
  });

  it("uses the Docker layout by default", () => {
    expect(loadConfig({ VINYLKRATE_DATA_DIR: " " }, "/app/dist")).toMatchObject({
      port: 8099,
      dbFile: "/data/vinylkrate.db",
      backupsDir: "/data/backups",
      migrationsDir: "/app/drizzle",
      assetsDir: "/app/assets",
    });
  });

  it("refuses a bad port", () => {
    expect(() => loadConfig({ PORT: "http" })).toThrow(/PORT/);
  });
});
