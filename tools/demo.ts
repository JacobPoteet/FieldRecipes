import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

// `npm run demo`: the app on sample recipes, with stand-ins for Day One and
// Claude and a scratch folder for its files. It never touches the real journal.
const scratch = mkdtempSync(join(tmpdir(), "field-recipes-demo-"));
const folder = (name: string) => {
  mkdirSync(join(scratch, name));
  return join(scratch, name);
};
Object.assign(process.env, {
  FIELD_RECIPES_HOME: folder("home"),
  FIELD_RECIPES_DAYONE: resolve("src/server/fake-dayone.ts"),
  FIELD_RECIPES_CLAUDE: resolve("src/server/fake-claude.ts"),
  DAYONE_CONFIG_DIR: folder("dayone"),
  CLAUDE_CONFIG_DIR: folder("claude"),
});
console.log(`Sample recipes; files in ${scratch}`);
await import("./dev.ts");
