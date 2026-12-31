import { expect, test } from "vitest";
import { dayOf, finds, missingOf, piecesOf } from "./words.ts";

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
