import { expect, test } from "vitest";
import { findingsOf, openIn, type Check } from "./check.ts";
import type { Recipe } from "./recipe.ts";

const recipe = { title: "Soup", groups: [{ name: null, items: ["Peas", "2  Carrots"] }], steps: [[{ text: "Simer the peas with " }, { text: "Corn Bread", bold: true }]], notes: [] } as unknown as Recipe;
const check: Check = { by: "claude", at: 0, uses: [[{ step: 0, at: 10, end: 14 }], []], unlisted: [{ name: "cornbread", step: 0, at: 20, end: 30 }], slips: [{ part: "step", place: 0, at: 0, end: 5, fix: "Simmer" }] };

test("a finding is known by the recipe's words, not Claude's", () => {
  expect(findingsOf(recipe, check).map(({ kind, index, key }) => [kind, index, key])).toEqual([
    ["unused", 1, "unused:2 carrots"],
    ["unlisted", 0, "unlisted:corn bread"],
    ["slip", 0, "slip:simer"],
  ]);
});

test("an extra need not be used", () => {
  const [peas, carrots] = ["Peas", "Carrots"];
  const unusedOf = (groups: Recipe["groups"]) => findingsOf({ ...recipe, groups }, { ...check, uses: [[], []], unlisted: [], slips: [] }).map(({ index }) => index);
  expect(unusedOf([{ name: "Core", items: [peas!] }, { name: "Extras", items: [carrots!], extra: true }])).toEqual([0]);
  expect(unusedOf([{ name: null, items: ["Peas (optional)", carrots!] }])).toEqual([1]);
});

test("one marked as fine is no longer open", () => {
  expect(openIn({ ...recipe, check, fine: ["unused:2 carrots", "slip:other"] }).map(({ kind }) => kind)).toEqual(["unlisted", "slip"]);
  expect(openIn({ ...recipe, check: null, fine: [] })).toEqual([]);
});
