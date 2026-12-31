import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { z } from "zod";
import type { Problem } from "../shared/check.ts";
import { ClaudeError } from "./claude.ts";
import { DayOneError } from "./dayone.ts";
import { ShelfError, type Shelves } from "./shelf.ts";

const LOCAL = /^(localhost|127\.0\.0\.1)(:\d+)?$/i;
const one = z.strictObject({ id: z.string().min(1).max(200) });
const mark = one.extend({ key: z.string().min(1).max(2000).nullable() });

// `client` is the built page's folder, or null in dev, where Vite serves it.
export function createApp(shelves: Shelves, client: string | null): Hono {
  const app = new Hono();

  // The journal is private and there is no login, so only this PC's own page
  // may ask. A site can point its own name at 127.0.0.1, so the name is
  // checked, and another page's request says where it came from.
  app.use(async (c, next) => {
    const host = c.req.header("host") ?? "";
    const origin = c.req.header("origin");
    const elsewhere = c.req.header("sec-fetch-site");
    const own = LOCAL.test(host) && (origin === undefined || origin === `http://${host}`) && (elsewhere === undefined || elsewhere === "same-origin" || elsewhere === "none");
    if (!own) return c.json<Problem>({ error: "Field Recipes answers only its own page on this PC." }, 403);
    await next();
    c.header("Cache-Control", "no-store");
    c.header("X-Frame-Options", "DENY");
  });

  app.get("/api/shelf", async (c) => c.json(await shelves.shelf()));
  app.post("/api/sync", async (c) => c.json(await shelves.sync()));
  app.post("/api/journal", async (c) => c.json(await shelves.choose(one.parse(await c.req.json()).id)));
  app.post("/api/check", async (c) => c.json(await shelves.check(one.parse(await c.req.json()).id)));
  app.post("/api/fine", async (c) => {
    const { id, key } = mark.parse(await c.req.json());
    return c.json(await shelves.mark(id, key));
  });
  app.post("/api/claude/sign-in", async (c) => {
    await shelves.signIn();
    return c.json({});
  });
  app.all("/api/*", (c) => c.json<Problem>({ error: "There is nothing here." }, 404));

  app.onError((error, c) => {
    if (error instanceof ClaudeError) return c.json<Problem>({ error: error.message, ...(error.signedOut && { fix: "claude" as const }), ...(error.halts && { halts: true as const }) }, 502);
    if (error instanceof DayOneError) return c.json<Problem>({ error: error.message }, 502);
    if (error instanceof ShelfError) return c.json<Problem>({ error: error.message }, 409);
    if (error instanceof z.ZodError || error instanceof SyntaxError) return c.json<Problem>({ error: "That request made no sense." }, 400);
    console.error(error);
    return c.json<Problem>({ error: "Something went wrong in Field Recipes. Try again." }, 500);
  });

  if (client) app.use(serveStatic({ root: client }));
  return app;
}
