import type { AddressInfo } from "node:net";
import { join, resolve } from "node:path";
import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { Shelves } from "./shelf.ts";

// Two folders up from src/server and from dist/desktop alike.
const root = resolve(import.meta.dirname, "../..");

export type Serving = { url: string; close: () => void };

// This PC only: nothing here has a login. `port` 0 takes any free one.
export function start({ home, port, dev = false }: { home: string; port: number; dev?: boolean }): Promise<Serving> {
  const app = createApp(new Shelves({ home }), dev ? null : join(root, "dist", "client"));
  return new Promise((ready, failed) => {
    const server = serve({ fetch: app.fetch, port, hostname: "127.0.0.1" }, (info: AddressInfo) => ready({ url: `http://127.0.0.1:${info.port}/`, close: () => server.close() }));
    server.on("error", failed);
  });
}
