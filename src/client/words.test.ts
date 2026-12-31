import { expect, test } from "vitest";
import type { Shelved } from "../shared/check.ts";
import type { Settings } from "../shared/settings.ts";
import { dayOf, finds, matchOf, missingOf, piecesOf, sectionsOf } from "./words.ts";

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

const shelved = (title: string | null, day: string, standing: Shelved["standing"] = "complete") => ({ title, at: Date.parse(day), zone: "UTC", standing }) as Shelved;
const listed = (recipes: Shelved[], sort: Settings["sort"], reversed: boolean) => sectionsOf(recipes, { sort, reversed, sources: ["#Mom", "#Web"] }).map(({ label, recipes }) => [label, recipes.map(({ title }) => title)]);

test("the index goes by status, date or name, either way round", () => {
  const all = [shelved("chili", "2024-05-01"), shelved("Éclairs", "2026-01-02", "empty"), shelved(null, "2025-03-03"), shelved("Beans", "2026-02-02")];
  expect(listed(all, "status", false)).toEqual([["Nothing written yet", ["Éclairs"]], ["Complete", ["Beans", null, "chili"]]]);
  expect(listed(all, "status", true)[0]![0]).toBe("Complete");
  expect(listed(all, "date", false)).toEqual([["2026", ["Beans", "Éclairs"]], ["2025", [null]], ["2024", ["chili"]]]);
  expect(listed(all, "date", true)).toEqual([["2024", ["chili"]], ["2025", [null]], ["2026", ["Éclairs", "Beans"]]]);
  expect(listed(all, "name", false)).toEqual([[null, ["Beans", "chili", "Éclairs", null]]]);
  expect(listed(all, "name", true)).toEqual([[null, ["Éclairs", "chili", "Beans", null]]]);
});

test("the index goes by where each recipe is from, the unsorted ones last", () => {
  const all = [["Pie", "#Recipe", "#Web"], ["Hash", "#Recipe"], ["Chili", "#Mom", "#Web"], ["Bread", "#Web"]].map(([title, ...tags]) => ({ ...shelved(title!, "2026-01-01"), tags }));
  expect(listed(all, "source", false)).toEqual([["Mom", ["Chili"]], ["Web", ["Bread", "Pie"]], ["No source yet", ["Hash"]]]);
  expect(listed(all, "source", true).map(([label]) => label)).toEqual(["Web", "Mom", "No source yet"]);
});

test("it only says the two match when that is known", () => {
  const sync = { at: 0, waiting: [], refused: [], known: true };
  expect([matchOf(sync, 1000), matchOf(sync, 9e6), matchOf({ ...sync, at: null }, 0), matchOf({ ...sync, known: false }, 0), matchOf({ ...sync, waiting: ["a"] }, 0), matchOf({ ...sync, waiting: ["a"], refused: ["b"] }, 0)]).toEqual(["same", "old", "unknown", "unknown", "ahead", "refused"]);
});
