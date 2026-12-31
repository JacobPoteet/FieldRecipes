import { expect, test } from "vitest";
import type { Shelved } from "../shared/check.ts";
import { amountIn, changedLines, dayOf, figuresIn, finds, matchOf, missingOf, piecesOf, remarkIn, sectionsOf } from "./words.ts";

test("marks cut a line across its own bold", () => {
  const line = [{ text: "Warm " }, { text: "olive oil", bold: true as const }, { text: "." }];
  const pieces = piecesOf(line, [{ at: 2, end: 10, kind: "lit" }, { at: 11, end: 14, kind: "unlisted" }]);
  expect(pieces.map(({ text, lit, unlisted }) => [text, lit, unlisted])).toEqual([["Wa", false, false], ["rm ", true, false], ["olive", true, false], [" ", false, false], ["oil", false, true], [".", false, false]]);
  expect(pieces.filter(({ bold }) => bold).map(({ text }) => text).join("")).toBe("olive oil");
});

test("a mark of no width marks nothing", () => {
  expect(piecesOf([{ text: "Mix." }], [{ at: 0, end: 0, kind: "lit" }])).toEqual([{ text: "Mix.", lit: false, unlisted: false, slip: false, fix: null }]);
});

test("the day is the one where it was written, and an odd zone is no trouble", () => {
  const at = Date.parse("2026-02-19T00:10:00Z");
  expect(dayOf({ at, zone: "America/New_York" }, "long")).toBe("February 18, 2026");
  expect(dayOf({ at, zone: "Nowhere/Else" }, "short")).toMatch(/^2\/1[89]\/26$/);
});

test("search looks in titles, tags and ingredients, accents or not", () => {
  const recipe = { title: "Chili", tags: ["#Mom"], groups: [{ name: null, items: ["Jalapeño"] }] } as unknown as Parameters<typeof finds>[0];
  expect([finds(recipe, "chili jalapeno"), finds(recipe, "mom"), finds(recipe, ""), finds(recipe, "beef")]).toEqual([true, true, true, false]);
});

test("what is missing reads as a list", () => {
  expect(missingOf({ missing: ["ingredients", "directions", "photo"] })).toBe("ingredients, directions, and a photo");
});

test("a slip's fix comes once, at its end, however it is cut", () => {
  const pieces = piecesOf([{ text: "Si" }, { text: "mer", bold: true }, { text: " it" }], [{ at: 0, end: 5, kind: "slip", fix: "Simmer" }, { at: 3, end: 8, kind: "lit" }]);
  expect(pieces.map(({ text, slip, fix }) => [text, slip, fix])).toEqual([["Si", true, null], ["m", true, null], ["er", true, "Simmer"], [" it", false, null]]);
});

test.each([
  ["1 3/4 cups flour", "1 3/4"],
  ["1-1/2 cups flour", "1-1/2"],
  ["½ teaspoon salt", "½"],
  ["1¾ cups milk", "1¾"],
  ["2-3 teaspoons curry powder", "2-3"],
  ["2 to 3 onions", "2 to 3"],
  ["1/2 to 1 1/2 cups water", "1/2 to 1 1/2"],
  ["28oz tomatoes", "28"],
  ["1.5 lb beef", "1.5"],
  ["80/20 beef", "80/20"],
  ["2% milk", ""],
  ["1/2-inch ginger", ""],
  ["Onions", ""],
])("%j opens with the amount %j", (item, amount) => {
  expect(item.slice(0, amountIn(item))).toBe(amount);
});

test("a fraction keeps its whole number, however it is written", () => {
  const said = (text: string) => figuresIn(text).map((each) => ("text" in each ? each.text : `<${each.whole}|${each.top}/${each.bottom}>`)).join("");
  expect(["1 3/4 cups", "1-1/2 cups", "½ cup", "1½ cups", "about 1/2 cup or 3 1⁄4", "2 (14 1/2 oz) cans", "15/16 inch"].map(said)).toEqual(["<1|3/4> cups", "<1|1/2> cups", "<|1/2> cup", "<1|1/2> cups", "about <|1/2> cup or <3|1/4>", "2 (<14|1/2> oz) cans", "<|15/16> inch"]);
  expect(["11/12/2026", "28 oz", "350"].map(said)).toEqual(["11/12/2026", "28 oz", "350"]);
});

test("a remark begins at its dash, and an amount after one is no remark", () => {
  const cut = (item: string) => item.slice(remarkIn(item));
  expect(["Green beans - precooked slightly", "Kidney beans -last", "Chili powder -1/4 cup +", "all-purpose flour"].map(cut)).toEqual([" - precooked slightly", " -last", "", ""]);
});

const shelved = (title: string | null, day: string, standing: Shelved["standing"] = "complete") => ({ title, at: Date.parse(day), zone: "UTC", standing }) as Shelved;
const listed = (...order: Parameters<typeof sectionsOf>) => sectionsOf(...order).map(({ label, recipes }) => [label, recipes.map(({ title }) => title)]);

test("the index goes by status, date or name, either way round", () => {
  const all = [shelved("chili", "2024-05-01"), shelved("Éclairs", "2026-01-02", "empty"), shelved(null, "2025-03-03"), shelved("Beans", "2026-02-02")];
  expect(listed(all, "status", false)).toEqual([["Nothing written yet", ["Éclairs"]], ["Complete", ["Beans", null, "chili"]]]);
  expect(listed(all, "status", true)[0]![0]).toBe("Complete");
  expect(listed(all, "date", false)).toEqual([["2026", ["Beans", "Éclairs"]], ["2025", [null]], ["2024", ["chili"]]]);
  expect(listed(all, "date", true)).toEqual([["2024", ["chili"]], ["2025", [null]], ["2026", ["Éclairs", "Beans"]]]);
  expect(listed(all, "name", false)).toEqual([[null, ["Beans", "chili", "Éclairs", null]]]);
  expect(listed(all, "name", true)).toEqual([[null, ["Éclairs", "chili", "Beans", null]]]);
});

test("it only says the two match when that is known", () => {
  const sync = { at: 0, waiting: [], refused: [], known: true };
  expect([matchOf(sync, 1000), matchOf(sync, 9e6), matchOf({ ...sync, at: null }, 0), matchOf({ ...sync, known: false }, 0), matchOf({ ...sync, waiting: ["a"] }, 0), matchOf({ ...sync, waiting: ["a"], refused: ["b"] }, 0)]).toEqual(["same", "old", "unknown", "unknown", "ahead", "refused"]);
});

test("a diff shows the lines that changed, and where others were", () => {
  const lines = changedLines([{ kind: "same", text: "Peas\nCorn\nHalf a " }, { kind: "gone", text: "leek" }, { kind: "added", text: "onion\nRice" }, { kind: "same", text: "\nOil" }]);
  expect(lines.map((line) => line?.map(({ text }) => text).join("|") ?? "...")).toEqual(["...", "Half a |leek|onion", "Rice", "..."]);
});
