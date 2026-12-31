import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Check, Problem, Shelf, Tagged } from "../shared/check.ts";
import { newDraft, type Draft, type Fields } from "../shared/draft.ts";
import type { Tidied } from "../shared/tidy.ts";
import { createApp } from "./app.ts";
import { Claude } from "./claude.ts";
import { DayOne, DayOneError, runner } from "./dayone.ts";
import { Shelves } from "./shelf.ts";

const ID = "0123456789ABCDEF0123456789ABCDEF";
let home: string;
let asked: string[][];
let breaks: string | null;
const pretend = (what: object) => writeFileSync(join(home, "fake-dayone.json"), JSON.stringify(what));
const written = () => asked.filter((args) => args.slice(0, 2).join(" ") === "entry write");

function app() {
  const env = { ...process.env, FIELD_RECIPES_DAYONE: resolve("src/server/fake-dayone.ts"), FIELD_RECIPES_CLAUDE: resolve("src/server/fake-claude.ts"), DAYONE_CONFIG_DIR: home, CLAUDE_CONFIG_DIR: home };
  const run = runner(env);
  const dayone = new DayOne(async (args, timeout, input) => {
    asked.push(args);
    const answer = await run(args, timeout, input);
    if (args.slice(0, 2).join(" ") === breaks) throw new DayOneError("It stopped halfway.");
    return answer;
  }, 1);
  return createApp(new Shelves({ home, dayone, claude: new Claude(undefined, env) }), null);
}
const headers = { host: "localhost:5183", origin: "http://localhost:5183" };
const post = (path: string, body: object, on = app()) => on.request(path, { method: "POST", body: JSON.stringify(body), headers });
const said = async <T,>(answer: Response | Promise<Response>) => (await (await answer).json()) as T;
const shelf = () => said<Shelf>(app().request("/api/shelf", { headers: { host: headers.host } }));
const toast = (change: Partial<Draft> = {}): Draft => ({ ...newDraft(ID, 5, ["#Recipe", "#WebRecipe"]), title: "Toast", ingredients: ["2 slices bread"], steps: ["Toast 2 slices bread."], ...change });

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "field-recipes-"));
  [asked, breaks] = [[], null];
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

describe("a draft", () => {
  test("is kept as it was last typed, and writes nothing to Day One", async () => {
    const one = app();
    await Promise.all(["T", "To", "Toast"].map((title) => post("/api/drafts", toast({ title }), one)));
    expect((await shelf()).drafts).toMatchObject([{ id: ID, title: "Toast" }]);
    expect(written()).toEqual([]);
  });

  test("thrown away goes from the shelf, and an undo brings it back", async () => {
    await post("/api/drafts", toast({ discarded: 9 }));
    expect((await shelf()).drafts).toEqual([]);
    await post("/api/drafts", toast());
    expect((await shelf()).drafts).toHaveLength(1);
  });

  test("that cannot be read is left alone, and costs no other", async () => {
    await post("/api/drafts", toast());
    const file = join(home, "drafts", `${ID.replace("0", "F")}.json`);
    writeFileSync(file, "{ half");
    expect((await shelf()).drafts).toHaveLength(1);
    expect((await post("/api/drafts", toast({ id: ID.replace("0", "F") }))).status).toBe(409);
    expect(readFileSync(file, "utf8")).toBe("{ half");
  });

  test("can be checked before it is sent", async () => {
    await post("/api/drafts", toast());
    expect(await said<Check>(post("/api/check", { id: ID }))).toMatchObject({ by: "claude", uses: [[{ step: 0 }]] });
  });
});

describe("a photo", () => {
  const send = (type: string, body: BodyInit, id = ID) => app().request(`/api/drafts/${id}/photo`, { method: "POST", body, headers: { ...headers, "content-type": type } });

  test("is kept beside the draft, and shown again", async () => {
    const { photo } = await said<{ photo: string }>(send("image/jpeg", "jpeg"));
    const back = await app().request(`/api/photos/${photo}`, { headers: { host: headers.host } });
    expect([back.headers.get("content-type"), await back.text()]).toEqual(["image/jpeg", "jpeg"]);
  });

  test("is only ever a photo of a draft", async () => {
    expect((await send("text/html", "<script>")).status).toBe(409);
    expect((await send("image/png", "x", "..%2F..%2Fx")).status).toBe(409);
    writeFileSync(join(home, "settings.json"), "{}");
    expect((await app().request("/api/photos/..%2Fsettings.json", { headers: { host: headers.host } })).status).toBe(409);
  });
});

describe("sending", () => {
  test("makes one entry with its words, tags and photo, and the draft goes", async () => {
    const { photo } = await said<{ photo: string }>(app().request(`/api/drafts/${ID}/photo`, { method: "POST", body: "jpeg", headers: { ...headers, "content-type": "image/jpeg" } }));
    await post("/api/drafts", toast({ photo }));
    const one = app();
    const [after] = await Promise.all([post("/api/drafts/send", { id: ID }, one), post("/api/drafts/send", { id: ID }, one)]);
    const { drafts, recipes, sync } = await said<Shelf>(after!);
    expect(drafts).toEqual([]);
    expect(recipes[0]).toMatchObject({ id: ID, title: "Toast", tags: ["#Recipe", "#WebRecipe"], photos: 1, standing: "complete", steps: [[{ text: "Toast " }, { text: "2 slices bread", bold: true }, { text: "." }]] });
    expect(sync.waiting).toEqual([ID]);
    expect(written()).toHaveLength(1);
    expect(written()[0]).not.toContain("Toast");
    // It is all still here, should anything go wrong later.
    expect(readdirSync(join(home, "drafts")).sort()).toEqual([photo, `${ID}.json`].sort());
    expect((await said<Shelf>(post("/api/sync", {}))).sync.waiting).toEqual([]);
  });

  test("that stopped halfway makes no second entry", async () => {
    await post("/api/drafts", toast());
    breaks = "entry write";
    expect((await post("/api/drafts/send", { id: ID })).status).toBe(502);
    breaks = null;
    expect((await said<Shelf>(post("/api/drafts/send", { id: ID }))).recipes.filter(({ id }) => id === ID)).toHaveLength(1);
    expect(written()).toHaveLength(1);
  });

  test("keeps the draft when Day One's tool will not take it", async () => {
    await post("/api/drafts", toast());
    pretend({ signedOut: true });
    expect((await post("/api/drafts/send", { id: ID })).status).toBe(502);
    pretend({});
    expect((await shelf()).drafts).toHaveLength(1);
  });

  test("a sent recipe is not typed over, or sent again once deleted in Day One", async () => {
    await post("/api/drafts", toast());
    await post("/api/drafts/send", { id: ID });
    expect((await post("/api/drafts", toast({ title: "Burnt" }))).status).toBe(409);
    pretend({});
    expect((await post("/api/drafts/send", { id: ID })).status).toBe(409);
    expect((await shelf()).drafts).toEqual([]);
  });

  test("needs a title, and never changes an entry that is there", async () => {
    await post("/api/drafts", toast({ title: " " }));
    expect((await said<Problem>(post("/api/drafts/send", { id: ID }))).error).toMatch(/title/);
    await post("/api/drafts", toast({ of: "tomato-soup" }));
    expect((await said<Problem>(post("/api/drafts/send", { id: ID }))).error).toMatch(/cannot change/);
    expect(written()).toEqual([]);
  });
});

describe("tags", () => {
  test("change on an entry without touching its words, and wait for a sync", async () => {
    const one = app();
    const [first, second] = await Promise.all([post("/api/tags", { id: "oat-bars", tags: ["#Recipe", "#MomsRecipe"] }, one), post("/api/tags", { id: "oat-bars", tags: ["#MomsRecipe", "#Recipe", "#Fall"] }, one)]);
    expect(await said<Tagged>(first!)).toMatchObject({ tags: ["#Recipe", "#MomsRecipe"], sync: { waiting: ["oat-bars"] } });
    expect((await said<Tagged>(second!)).tags).toEqual(["#Recipe", "#MomsRecipe", "#Fall"]);
    expect(asked.filter((args) => args[1] === "tag").map((args) => args.slice(6))).toEqual([["--add=#MomsRecipe", "--remove=#Baking"], ["--add=#Fall"]]);
    expect((await shelf()).recipes.find(({ id }) => id === "oat-bars")!.tags).toEqual(["#Recipe", "#MomsRecipe", "#Fall"]);
    expect(written()).toEqual([]);
  });

  test("that are the same already ask nothing of Day One", async () => {
    await post("/api/tags", { id: "tomato-soup", tags: ["#Recipe"] });
    expect(asked.some((args) => args[1] === "tag")).toBe(false);
    expect((await post("/api/tags", { id: "gone", tags: [] })).status).toBe(409);
  });
});

describe("Claude's help", () => {
  const none: Fields = { title: "", yields: "", ingredients: [], steps: [], notes: [] };

  test("sorts rough words, and needs no Claude for a recipe with its headings", async () => {
    expect(await said<Fields>(post("/api/drafts/sort", { filed: none, rough: "Rolls\n2 cups flour\nmix it\nbake it" }))).toEqual({ ...none, title: "Rolls", ingredients: ["2 cups flour"], steps: ["mix it", "bake it"] });
    writeFileSync(join(home, "signed-out"), "");
    expect(await said<Fields>(post("/api/drafts/sort", { filed: none, rough: "Rolls\nServes 4\nIngredients\n2 cups flour\nDirections\nMix it" }))).toEqual({ ...none, title: "Rolls", yields: "4", ingredients: ["2 cups flour"], steps: ["Mix it"] });
    expect((await said<Problem>(post("/api/drafts/sort", { filed: none, rough: "Rolls" }))).fix).toBe("claude");
  });

  test("interviews him from nothing until there is no more to ask", async () => {
    const filed = { ...none, title: "Hash" };
    writeFileSync(join(home, "signed-out"), "");
    const first = await said<string[]>(post("/api/drafts/ask", { filed, talk: [] }));
    expect(first).toHaveLength(2);
    rmSync(join(home, "signed-out"));
    const talk = [{ question: first[0]!, answer: "potatoes, 1 onion" }, { question: first[1]!, answer: "Chop it. Fry it" }];
    const now = await said<Fields>(post("/api/drafts/answer", { filed, talk }));
    expect(now).toEqual({ ...filed, ingredients: ["potatoes", "1 onion"], steps: ["Chop it", "Fry it"] });
    const [next] = await said<string[]>(post("/api/drafts/ask", { filed: now, talk }));
    expect(next).toBe("How long does it cook?");
    const more = [{ question: next!, answer: "20 minutes" }];
    expect((await said<Fields>(post("/api/drafts/answer", { filed: now, talk: more }))).steps).toEqual(["Chop it", "Fry it for 20 minutes"]);
    expect(await said<string[]>(post("/api/drafts/ask", { filed: now, talk: [...talk, ...more] }))).toEqual([]);
    // Passing on a question changes nothing, and needs no Claude.
    expect(await said<Fields>(post("/api/drafts/answer", { filed: now, talk: [{ question: "x", answer: "" }] }))).toEqual(now);
  });

  test("tidies, and asks", async () => {
    const { changes, questions } = await said<Tidied>(post("/api/drafts/tidy", { ...none, ingredients: ["2 tbsp oil"], steps: ["Heat teh oven", "Mix it; then bake it"] }));
    expect(changes.map(({ to, small }) => [to.length, small])).toEqual([[1, true], [1, true], [2, false]]);
    expect(questions).toEqual([{ field: "steps", place: 0, question: "How hot should the oven be?" }]);
    expect(existsSync(join(home, "drafts"))).toBe(false);
  });
});
