// Starts VinylKrate inside Home Assistant: turns the app's options into
// VinylKrate's env vars, gives VinylKrate its data folder, then drops from root to the node user.
import { lchownSync, lstatSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** The node user in the image. */
const NODE = 1000;

const options = JSON.parse(readFileSync("/data/options.json", "utf8"));
process.env.VINYLKRATE_LOG_LEVEL = options.log_level;
// Home Assistant gives every app a key to its API. VinylKrate doesn't use it.
delete process.env.SUPERVISOR_TOKEN;
delete process.env.HASSIO_TOKEN;

/**
 * Gives a folder and everything in it to the node user. Never follows links:
 * this runs as root, and a link could point outside the folder. The folder
 * itself goes last, so a stop halfway is redone.
 * @param {string} folder
 */
function giveToNode(folder) {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) giveToNode(path);
    else lchownSync(path, NODE, NODE);
  }
  lchownSync(folder, NODE, NODE);
}

const dir = process.env.VINYLKRATE_DATA_DIR ?? "/data/vinylkrate";
mkdirSync(dir, { recursive: true });
/** @param {string} path */
const isNodes = (path) => (lstatSync(path, { throwIfNoEntry: false })?.uid ?? NODE) === NODE;
// Root owns the folder on the first start, and everything in it after a
// restored backup. Also the database alone, when someone copied one in.
if (!isNodes(dir) || !isNodes(join(dir, "vinylkrate.db"))) giveToNode(dir);

// Node's types mark these as missing on Windows.
const linux = /** @type {Required<NodeJS.Process>} */ (process);
linux.setgroups([NODE]);
linux.setgid(NODE);
linux.setuid(NODE);
// @ts-expect-error Only there in the image.
await import("./dist/index.js");
