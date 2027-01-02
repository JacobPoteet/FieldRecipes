import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Check, Problem, Shelf, Snapshot } from "../shared/check.ts";
import type { RecipeDiff } from "../shared/diff.ts";
import { createApp } from "./app.ts";
import { Claude } from "./claude.ts";
import { DayOne, findDayOne, outcomeOf, runner } from "./dayone.ts";
import { Shelves } from "./shelf.ts";

// The whole server over the stand-ins, as a page would use it.
let home: string;
let asked: string[][];
const pretend = (what: object) => writeFileSync(join(home, "fake-dayone.json"), JSON.stringify(what));

function app() {
  const env = { ...process.env, FIELD_RECIPES_DAYONE: resolve("src/server/fake-dayone.ts"), FIELD_RECIPES_CLAUDE: resolve("src/server/fake-claude.ts"), DAYONE_CONFIG_DIR: home, CLAUDE_CONFIG_DIR: home };
  const run = runner(env);
  const dayone = new DayOne((args, timeout, input) => {
    asked.push(args);
    return run(args, timeout, input);
  }, 1);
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
    expect(shelf.recipes.map(({ standing }) => standing)).toEqual(["complete", "complete", "complete", "photo", "partial", "partial", "empty", "empty", "empty", "empty", "empty"]);
    expect(shelf.recipes[0]!.check).toMatchObject({ by: "name", unlisted: [] });
    expect(shelf.recipes[4]!.check).toBeNull();
  });

  test("only lists, and reads no journal but the recipes", async () => {
    await get("/api/shelf");
    expect(asked.every((args) => args[0] === "list" || args.join(" ") === "outbox list")).toBe(true);
    const read = asked.filter((args) => args[1] === "entries").map((args) => args[args.indexOf("--journal-id") + 1]);
    expect(new Set(read)).toEqual(new Set(["recipes"]));
  });

  test("asks which journal when none is called Recipes, and remembers", async () => {
    pretend({ journals: [{ id: "diary", name: "Journal" }, { id: "recipes", name: "Food" }] });
    const before = (await (await get("/api/shelf")).json()) as Shelf;
    expect(before).toMatchObject({ journal: null, recipes: [], choices: [{ name: "Journal" }, { name: "Food" }] });
    expect(asked.some((args) => args[1] === "entries")).toBe(false);
    await post("/api/settings", { journal: "recipes" });
    expect((await (await get("/api/shelf")).json()) as Shelf).toMatchObject({ journal: { name: "Food" } });
    expect((await post("/api/settings", { journal: "gone" })).status).toBe(409);
  });

  test("says how to fix a signed-out Day One", async () => {
    pretend({ signedOut: true });
    const answer = await get("/api/shelf");
    expect(answer.status).toBe(502);
    expect(((await answer.json()) as Problem).error).toMatch(/dayone setup/);
  });
});

describe("how it stands to Day One", () => {
  const shelfOf = async (answer: Response | Promise<Response>) => (await (await answer).json()) as Shelf;

  test("says when the two last matched, and what is waiting to go", async () => {
    pretend({ refuses: ["entry:recipes:bean-chili"], queue: [{ id: "entry:recipes:oat-bars", status: "pending" }, { id: "original_media:recipes:oat-bars:m1", status: "pending" }, { id: "entry:recipes:bean-chili", status: "failed" }, { id: "entry:diary:secret", status: "pending" }] });
    expect((await shelfOf(get("/api/shelf"))).sync).toEqual({ at: null, waiting: ["oat-bars"], refused: ["bean-chili"], known: true });
    const { sync } = await shelfOf(post("/api/sync"));
    // Tried once more, and no other journal is.
    expect(asked.filter((args) => args[1] === "retry").map((args) => args.at(-1))).toEqual(["entry:recipes:bean-chili"]);
    expect(sync).toMatchObject({ waiting: [], refused: ["bean-chili"] });
    expect(Date.now() - sync.at!).toBeLessThan(10_000);
    expect((await shelfOf(get("/api/shelf"))).sync.at).toBe(sync.at);
  });

  test("says which recipes a sync changed", async () => {
    pretend({ brings: { "bean-chili": "# Four-Bean Chili" } });
    expect(await shelfOf(post("/api/sync"))).toMatchObject({ news: ["bean-chili"] });
    expect(await shelfOf(post("/api/sync"))).toMatchObject({ news: [] });
  });

  test("waits its turn while another program syncs", async () => {
    pretend({ busy: 2 });
    expect((await post("/api/sync")).status).toBe(200);
    expect(asked.filter(([verb]) => verb === "sync")).toHaveLength(3);
    pretend({ busy: 99 });
    expect(((await (await post("/api/sync")).json()) as Problem).error).toMatch(/Another program/);
  });

  test("a sync that reached nothing is no match", async () => {
    pretend({ offline: true });
    expect((await post("/api/sync")).status).toBe(502);
    expect((await shelfOf(get("/api/shelf"))).sync.at).toBeNull();
  });

  test("only the recipes' own part of a sync counts", () => {
    const answer = (...resources: [string, string][]) => JSON.stringify({ ok: true, locked: false, resources: resources.map(([resource, status]) => ({ resource, status })) });
    expect(outcomeOf(answer(["journals", "success"], ["entries:r", "success"]), "r")).toBe("done");
    expect(outcomeOf(answer(["journals", "success"], ["entries:r", "error"]), "r")).toBe("skipped");
    expect(outcomeOf(answer(["entries:other", "success"]), "r")).toBe("skipped");
    expect(outcomeOf(answer(["journals", "error"], ["outbox:post", "success"]), "r")).toBe("offline");
    expect(() => outcomeOf("{}", "r")).toThrow(/does not know/);
  });
});

describe("settings", () => {
  test("change one at a time, and an old or broken one falls back alone", async () => {
    writeFileSync(join(home, "settings.json"), '{"journal":"recipes","sort":"sideways","reversed":true}');
    const one = app();
    const [first] = await Promise.all([post("/api/settings", { extras: ["Core"] }, one), post("/api/settings", { sort: "name" }, one)]);
    expect(await first!.json()).toEqual({ journal: "recipes", sort: "status", reversed: true, autoSync: true, hideExtras: false, calm: false, always: ["#Recipe"], sources: ["#MomsRecipe", "#WebRecipe", "#BookRecipe", "#MyRecipe"], extras: ["Core"] });
    expect(JSON.parse(readFileSync(join(home, "settings.json"), "utf8"))).toMatchObject({ sort: "name", extras: ["Core"] });
    expect((await post("/api/settings", { sort: "sideways" })).status).toBe(400);
  });

  test("the extras are the groups named there, and never asks Claude again", async () => {
    const rice = async () => ((await (await get("/api/shelf")).json()) as Shelf).recipes.find(({ id }) => id === "fried-rice")!;
    expect((await rice()).groups.map(({ name, extra }) => [name, extra])).toEqual([["Core", undefined], ["Extras", true]]);
    await post("/api/check", { id: "fried-rice" });
    await post("/api/settings", { extras: ["cores"] });
    expect((await rice()).groups.map(({ extra }) => extra)).toEqual([true, undefined]);
    expect((await rice()).check!.by).toBe("claude");
  });
});

describe("snapshots", () => {
  const list = async () => (await (await get("/api/snapshots")).json()) as Snapshot[];

  test("the app takes one when something changed, and compares any two", async () => {
    await get("/api/shelf");
    await get("/api/shelf");
    expect(await list()).toMatchObject([{ by: "app", name: null, count: 11, changed: null }]);
    pretend({ brings: { untitled: "# Toast\nDirections:\n1. Toast the bread." } });
    await post("/api/sync");
    const [now, before] = await list();
    expect(now).toMatchObject({ by: "app", changed: 1 });
    const changes = (await (await post("/api/snapshots/compare", { from: before!.id, to: now!.id })).json()) as RecipeDiff[];
    expect(changes).toEqual([{ id: "untitled", title: "Toast", change: "changed", parts: [{ part: "Title", lines: [[{ kind: "added", text: "Toast" }]] }, { part: "Directions", lines: [[{ kind: "added", text: "Toast the bread." }]] }] }]);
    expect(await (await post("/api/snapshots/compare", { from: now!.id, to: now!.id })).json()).toEqual([]);
  });

  test("one taken by hand is kept even when nothing changed", async () => {
    await get("/api/shelf");
    expect(await (await post("/api/snapshots", { name: " Before the holidays " })).json()).toMatchObject([{ by: "hand", name: "Before the holidays", changed: 0 }, { by: "app" }]);
    expect((await post("/api/snapshots/compare", { from: "../settings", to: "../settings" })).status).toBe(400);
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

  test("is kept beside the others, until there are none", async () => {
    const one = app();
    await Promise.all([post("/api/fine", { id: "tomato-soup", keys: ["unused:a", "unused:b", "unused:a"] }, one), post("/api/fine", { id: "oat-bars", keys: ["unused:c"] }, one)]);
    expect(await fineOf()).toEqual(["unused:a", "unused:b"]);
    expect(await (await post("/api/fine", { id: "tomato-soup", keys: [] })).json()).toEqual([]);
    expect(await fineOf()).toEqual([]);
    expect(JSON.parse(readFileSync(join(home, "fine.json"), "utf8"))).toEqual({ "oat-bars": ["unused:c"] });
  });

  test("never writes over a file it cannot read", async () => {
    writeFileSync(join(home, "fine.json"), "{ half");
    expect(await fineOf()).toEqual([]);
    expect((await post("/api/fine", { id: "tomato-soup", keys: ["unused:a"] })).status).toBe(409);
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
