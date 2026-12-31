// `npm run dev`: the API server and Vite, side by side, reloading on save.
//
// The API takes the first free port from 3100 and Vite's proxy is told which,
// through FIELD_RECIPES_API_PORT. So a second checkout, such as a worktree, starts
// its own API beside one already on 3100 instead of quietly showing (and
// reading) the other checkout. PORT is the page's port, Vite's, and
// never the API's.

import { createServer } from "node:net";
import concurrently from "concurrently";

const api = await freePort(Number(process.env.FIELD_RECIPES_API_PORT ?? 3100));
if (api !== 3100) console.log(`Port 3100 is taken, so this API is on ${api}.`);

const env = { FIELD_RECIPES_API_PORT: String(api) };
const { result } = concurrently(
  [
    { command: "node --watch src/server/main.ts --dev", name: "server", prefixColor: "blue", env },
    { command: "vite", name: "client", prefixColor: "magenta", env },
  ],
  { killOthersOn: ["failure", "success"] },
);
await result.catch(() => process.exit(1));

// The first port from `start` that nothing listens on.
async function freePort(start: number): Promise<number> {
  for (let port = start; port < start + 100; port++) {
    if (await isFree(port)) return port;
  }
  throw new Error(`No free port from ${start} to ${start + 99}`);
}

// Free on every address. Windows lets a listener on 0.0.0.0 share a port
// with one on 127.0.0.1, such as the desktop app's server, and Vite's proxy
// would then reach that one, so loopback is checked on its own.
async function isFree(port: number): Promise<boolean> {
  return (await isFreeOn(port, "127.0.0.1")) && (await isFreeOn(port, "0.0.0.0"));
}

function isFreeOn(port: number, host: string): Promise<boolean> {
  return new Promise((answer) => {
    const probe = createServer()
      .once("error", () => answer(false))
      .once("listening", () => probe.close(() => answer(true)))
      .listen(port, host);
  });
}
