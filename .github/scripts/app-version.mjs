// Prints the version the Android app is built as: the last release, moved up by
// the commits since then with the release rules in .releaserc.json. Works on any
// branch, unlike next-version.mjs, and needs no access to GitHub.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
// @ts-expect-error The package has no types.
import { analyzeCommits } from "@semantic-release/commit-analyzer";

/** @param {string[]} args */
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();

const tag = git("describe", "--tags", "--abbrev=0", "--match", "v[0-9]*");
const commits = git("log", "-z", "--format=%H%n%B", `${tag}..HEAD`)
  .split("\0")
  .filter(Boolean)
  .map((entry) => {
    const end = entry.indexOf("\n");
    return { hash: entry.slice(0, end), message: entry.slice(end + 1).trim() };
  });
const [, rules] = JSON.parse(readFileSync(".releaserc.json", "utf8")).plugins[0];
/** @type {"major" | "minor" | "patch" | null} */
const type = await analyzeCommits(rules, { cwd: process.cwd(), commits, logger: { log() {} } });

const [major = 0, minor = 0, patch = 0] = tag.slice(1).split(".").map(Number);
const next = { major: [major + 1, 0, 0], minor: [major, minor + 1, 0], patch: [major, minor, patch + 1] };
console.log((type ? next[type] : [major, minor, patch]).join("."));
