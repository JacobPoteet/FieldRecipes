import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Check, Problem, Shelf } from "../shared/check.ts";
import { createApp } from "./app.ts";
import { Claude } from "./claude.ts";
import { DayOne, findDayOne, reachedNothing, runner } from "./dayone.ts";
import { Shelves } from "./shelf.ts";

// The whole server over the stand-ins, as a page would use it.
let home: string;
let asked: string[][];
const pretend = (what: object) => writeFileSync(join(home, "fake-dayone.json"), JSON.stringify(what));

function app() {
  const env = { ...process.env, FIELD_RECIPES_DAYONE: resolve("src/server/fake-dayone.ts"), FIELD_RECIPES_CLAUDE: resolve("src/server/fake-claude.ts"), DAYONE_CONFIG_DIR: home, CLAUDE_CONFIG_DIR: home };
  const run = runner(env);
  const dayone = new DayOne((args, timeout) => {
    asked.push(args);
    return run(args, timeout);
  });
  return createApp(new Shelves({ home, dayone, claude: new Claude(undefined, env) }), null);
}
const get = (path: string, headers: Record<string, string> = {}) => app().request(path, { headers: { host: "127.0.0.1:3100", ...headers } });
const post = (path: string, body: object = {}, on = app()) => on.request(path, { method: "POST", body: JSON.stringify(body), headers: { host: "localhost:5183", origin: "http://localhost:5183" } });

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "field-recipes-"));
  asked = [];
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

describe("the shelf", () => {
  test("holds every recipe, page after page, and what each lacks", async () => {
    const shelf = (await (await get("/api/shelf")).json()) as Shelf;
    expect(shelf.journal).toEqual({ id: "recipes", name: "Recipes" });
    expect(shelf.recipes.map(({ standing }) => standing)).toEqual(["complete", "complete", "photo", "partial", "partial", "empty", "empty", "empty", "empty", "empty"]);
    expect(shelf.recipes[0]!.check).toMatchObject({ by: "name", unlisted: [] });
    expect(shelf.recipes[3]!.check).toBeNull();
  });

  test("only lists, and reads no journal but the recipes", async () => {
    await get("/api/shelf");
    expect(asked.every(([verb]) => verb === "list")).toBe(true);
    const read = asked.filter((args) => args[1] === "entries").map((args) => args[args.indexOf("--journal-id") + 1]);
    expect(new Set(read)).toEqual(new Set(["recipes"]));
  });

  test("asks which journal when none is called Recipes, and remembers", async () => {
    pretend({ journals: [{ id: "diary", name: "Journal" }, { id: "recipes", name: "Food" }] });
    const before = (await (await get("/api/shelf")).json()) as Shelf;
    expect(before).toMatchObject({ journal: null, recipes: [], choices: [{ name: "Journal" }, { name: "Food" }] });
    expect(asked.some((args) => args[1] === "entries")).toBe(false);
    await post("/api/journal", { id: "recipes" });
    expect((await (await get("/api/shelf")).json()) as Shelf).toMatchObject({ journal: { name: "Food" } });
    expect((await post("/api/journal", { id: "gone" })).status).toBe(409);
  });

  test("says how to fix a signed-out Day One", async () => {
    pretend({ signedOut: true });
    const answer = await get("/api/shelf");
    expect(answer.status).toBe(502);
    expect(((await answer.json()) as Problem).error).toMatch(/dayone setup/);
  });

  test("a sync that reached nothing is no success", async () => {
    expect((await post("/api/sync")).status).toBe(200);
    pretend({ offline: true });
    expect(((await (await post("/api/sync")).json()) as Problem).error).toMatch(/could not be reached/);
    expect(reachedNothing("{}")).toBe(false);
  });
});

describe("a check", () => {
  test("is kept for the words Claude read", async () => {
    const check = (await (await post("/api/check", { id: "tomato-soup" })).json()) as Check;
    expect(check.by).toBe("claude");
    expect(check.uses.map((uses) => uses.length)).toEqual([1, 1, 0, 1, 1, 1, 0]);
    expect(check.unlisted.map(({ name }) => name)).toEqual(["Grilled cheese", "Red pepper flakes"]);
    const shelf = (await (await get("/api/shelf")).json()) as Shelf;
    expect(shelf.recipes[0]!.check).toEqual(check);
    expect(Object.keys(JSON.parse(readFileSync(join(home, "checks.json"), "utf8")))).toHaveLength(1);
  });

  test("two at once are both kept", async () => {
    const one = app();
    await Promise.all([post("/api/check", { id: "tomato-soup" }, one), post("/api/check", { id: "oat-bars" }, one)]);
    expect(Object.keys(JSON.parse(readFileSync(join(home, "checks.json"), "utf8")))).toHaveLength(2);
  });

  test("offers a sign-in when that is what it needs", async () => {
    writeFileSync(join(home, "signed-out"), "");
    const answer = await post("/api/check", { id: "tomato-soup" });
    expect(await answer.json()).toEqual({ error: "Claude is signed out on this PC.", fix: "claude", halts: true });
  });

  test("needs both halves of a recipe", async () => {
    expect((await post("/api/check", { id: "bean-chili" })).status).toBe(409);
    expect((await post("/api/check", { id: "nobody" })).status).toBe(409);
    expect((await post("/api/check", {})).status).toBe(400);
  });
});

describe("a finding marked as fine", () => {
  const fineOf = async () => ((await (await get("/api/shelf")).json()) as Shelf).recipes[0]!.fine;

  test("is kept, once, until they are all shown again", async () => {
    const one = app();
    await Promise.all(["unused:a", "unused:b", "unused:a"].map((key) => post("/api/fine", { id: "tomato-soup", key }, one)));
    await post("/api/fine", { id: "oat-bars", key: "unused:c" }, one);
    expect(await fineOf()).toEqual(["unused:a", "unused:b"]);
    expect(await (await post("/api/fine", { id: "tomato-soup", key: null })).json()).toEqual([]);
    expect(await fineOf()).toEqual([]);
    expect(JSON.parse(readFileSync(join(home, "fine.json"), "utf8"))).toEqual({ "oat-bars": ["unused:c"] });
  });

  test("never writes over a file it cannot read", async () => {
    writeFileSync(join(home, "fine.json"), "{ half");
    expect(await fineOf()).toEqual([]);
    expect((await post("/api/fine", { id: "tomato-soup", key: "unused:a" })).status).toBe(409);
    expect(readFileSync(join(home, "fine.json"), "utf8")).toBe("{ half");
  });
});

describe("who may ask", () => {
  test.each([
    [{ host: "recipes.example:3100" }],
    [{ origin: "http://evil.example" }],
    [{ origin: "http://127.0.0.1:9999" }],
    [{ "sec-fetch-site": "cross-site" }],
    [{ "sec-fetch-site": "same-site" }],
  ])("not %o", async (headers) => {
    const answer = await get("/api/shelf", headers as Record<string, string>);
    expect(answer.status).toBe(403);
    expect(asked).toEqual([]);
  });
});

test("Day One's program is found behind npm's script", () => {
  const at = "C:\\Users\\a\\AppData\\Roaming\\npm\\node_modules\\@dayone\\cli\\node_modules\\@dayone\\cli-win32-x64\\dayone.exe";
  expect(findDayOne({ PATH: "C:\\x", APPDATA: "C:\\Users\\a\\AppData\\Roaming" }, "win32", (path) => path === at)).toBe(at);
});
