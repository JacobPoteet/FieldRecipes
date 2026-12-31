import { resolve } from "node:path";
import { start } from "./serve.ts";

// `node src/server/main.ts`, without the Windows app. `--dev` leaves the page
// to Vite. Settings and saved checks go in FIELD_RECIPES_HOME.
const dev = process.argv.includes("--dev");
const port = Number((dev ? process.env.FIELD_RECIPES_API_PORT : process.env.PORT) ?? 3100);
const { url } = await start({ home: resolve(process.env.FIELD_RECIPES_HOME ?? ".field-recipes"), port, dev });
console.log(`Field Recipes ${dev ? "API " : ""}on ${url}`);
