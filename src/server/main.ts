import { resolve } from "node:path";
import { faultsIn, start } from "./serve.ts";

// `node src/server/main.ts`, without the Windows app. `--dev` leaves the page
// to Vite. Settings and saved checks go in FIELD_RECIPES_HOME.
const dev = process.argv.includes("--dev");
const port = Number((dev ? process.env.FIELD_RECIPES_API_PORT : process.env.PORT) ?? 3100);
const home = resolve(process.env.FIELD_RECIPES_HOME ?? ".field-recipes");
const faults = faultsIn(home, dev);
// Node stops here anyway; the error is kept first.
process.on("uncaughtException", (error) => {
  console.error(error);
  void faults.note({ kind: "app", error }).finally(() => process.exit(1));
});
process.on("unhandledRejection", (reason) => {
  console.error(reason);
  if (reason instanceof Error) void faults.note({ kind: "app", error: reason });
});
const { url } = await start({ home, port, dev, faults });
console.log(`Field Recipes ${dev ? "API " : ""}on ${url}`);
