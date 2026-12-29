// Copies the mod into the Herdr app's folder. Run it again after a change: the
// app reloads the mod by itself. It never edits keys.json, only says what to add.
import { cpSync, existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const root = import.meta.dirname;
const appHome = process.env.HERDR_APP_HOME ?? join(homedir(), ".config", "herdr-app");
const readKeys = (folder) => JSON.parse(readFileSync(join(folder, "keys.json"), "utf8")).global ?? {};

if (!existsSync(join(appHome, "keys.json"))) {
  console.error(`No Herdr app folder at ${appHome}. Open the app once, or set HERDR_APP_HOME.`);
  process.exit(1);
}

const target = join(appHome, "mods", "github-kanban");
cpSync(join(root, "mods", "github-kanban"), target, { recursive: true });
console.log(`Copied the mod to ${target}`);

const bound = readKeys(appHome);
for (const [key, action] of Object.entries(readKeys(root))) {
  if (Object.values(bound).includes(action)) continue;
  const taken = bound[key] ? ` (${key} is ${JSON.stringify(bound[key])} now, so pick another key)` : "";
  console.log(`To open it with a key, add this to "global" in ${join(appHome, "keys.json")}${taken}:\n  ${JSON.stringify(key)}: ${JSON.stringify(action)}`);
}
