import type { AddressInfo } from "node:net";
import { readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseEnv } from "node:util";
import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { ClaudeError, findClaude } from "./claude.ts";
import { DayOneError, findDayOne } from "./dayone.ts";
import { Faults } from "./faults.ts";
import { passEnv, versionOf } from "./program.ts";
import { Shelves } from "./shelf.ts";

// Two folders up from src/server and from dist/desktop alike.
const root = resolve(import.meta.dirname, "../..");

export type Serving = { url: string; close: () => void };

const clientRoot = join(root, "dist", "client");
const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { version: string };

// The app's errors. It files them only from a build, on the real tools, with a
// token in the home folder's .env or the environment.
export function faultsIn(home: string, dev = false): Faults {
  const pretending = process.env.FIELD_RECIPES_DAYONE || process.env.FIELD_RECIPES_CLAUDE;
  return new Faults({
    path: join(home, "faults.json"),
    version,
    built: dev || pretending ? null : builtAt(),
    clientRoot: dev ? null : clientRoot,
    token: () => tokenIn(home),
    versionOf: (tool) => versionOf(tool === "Day One" ? findDayOne(process.env) : findClaude(process.env), passEnv(process.env, /^dayone_/i)),
  });
}

function builtAt(): string | null {
  try {
    return statSync(join(clientRoot, "index.html")).mtime.toISOString();
  } catch {
    return null;
  }
}

function tokenIn(home: string): string | null {
  let kept: string | undefined;
  try {
    kept = parseEnv(readFileSync(join(home, ".env"), "utf8").replace(/^\uFEFF/, "")).FIELD_RECIPES_REPORT_TOKEN;
  } catch {
    // No file, so none kept there.
  }
  return (kept ?? process.env.FIELD_RECIPES_REPORT_TOKEN)?.trim() || null;
}

// This PC only: nothing here has a login. `port` 0 takes any free one.
export function start({ home, port, dev = false, faults = faultsIn(home, dev) }: { home: string; port: number; dev?: boolean; faults?: Faults }): Promise<Serving> {
  const onFault = (kind: "snapshot" | "tool", error: unknown) => {
    const broke = error instanceof DayOneError || error instanceof ClaudeError ? error.broke : null;
    if (broke) void faults.note({ kind: "tool", error: error as Error, broke });
    else if (kind === "snapshot" && error instanceof Error) void faults.note({ kind, error });
  };
  const app = createApp(new Shelves({ home, onFault }), dev ? null : clientRoot, faults);
  void faults.catchUp();
  return new Promise((ready, failed) => {
    const server = serve({ fetch: app.fetch, port, hostname: "127.0.0.1" }, (info: AddressInfo) => ready({ url: `http://127.0.0.1:${info.port}/`, close: () => server.close() }));
    server.on("error", failed);
  });
}
