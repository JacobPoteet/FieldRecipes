import { expect, test } from "vitest";
import { diffLines, diffRecipes, diffWords } from "./diff.ts";
import type { Recipe } from "./recipe.ts";

const said = (before: string, after: string) => diffWords(before, after).map(({ kind, text }) => (kind === "same" ? text : kind === "gone" ? `[-${text}-]` : `{+${text}+}`)).join("");

test.each([
  ["Fry the onion", "Fry the onion", "Fry the onion"],
  ["Fry the onion", "Fry one onion", "Fry [-the-]{+one+} onion"],
  ["", "New", "{+New+}"],
  ["Old", "", "[-Old-]"],
  ["Peas\nCorn\nBeans", "Peas\nBeans", "Peas\n[-Corn\n-]Beans"],
  ["cook the beef well", "brown some beef well", "[-cook the-]{+brown some+} beef well"],
])("%j to %j", (before, after, wanted) => {
  expect(said(before, after)).toBe(wanted);
});

test("both sides can be put back together, whatever they are", () => {
  const pick = (seed: number) => Array.from({ length: 30 }, (_, i) => ["a", "b", "c", " ", "\n", "d e"][(seed * (i + 3) * 7 + i * i) % 6]).join("");
  for (let i = 1; i < 60; i++) {
    const [before, after] = [pick(i), pick(i + 17)];
    const pieces = diffWords(before, after);
    expect(pieces.filter(({ kind }) => kind !== "added").map(({ text }) => text).join("")).toBe(before);
    expect(pieces.filter(({ kind }) => kind !== "gone").map(({ text }) => text).join("")).toBe(after);
  }
});

test("a line edited is told from one swapped for another", () => {
  const read = (before: string, after: string) => diffLines(before, after).map((line) => line?.map(({ kind, text }) => (kind === "same" ? text : kind === "gone" ? `-${text}` : `+${text}`)).join("|") ?? "...");
  expect(read("Peas\nOnion\nChili powder\nSalt", "Peas\n1 1/2 lb beef\n4 beans\nSalt")).toEqual(["...", "-Onion", "-Chili powder", "+1 1/2 lb beef", "+4 beans", "..."]);
  expect(read("2 cups cold rice", "2 eggs\n3 cups cold rice")).toEqual(["+2 eggs", "-2|+3| cups cold rice"]);
  expect(read("a\nb\nc", "a\nb\nc")).toEqual(["..."]);
});

const recipe = (change: Partial<Recipe> = {}): Recipe => ({ id: "x", at: 0, zone: null, title: "Soup", yields: null, intro: [], groups: [{ name: null, items: ["Peas"] }], steps: [[{ text: "Boil" }]], notes: [], photos: 1, tags: [], missing: [], standing: "complete", ...change });

test("only the parts that changed are there", () => {
  expect(diffRecipes(recipe(), recipe())).toBeNull();
  expect(diffRecipes(recipe(), recipe({ photos: 2, yields: "4" }))).toMatchObject({ change: "changed", parts: [{ part: "Yields" }, { part: "Photos", lines: [[{ kind: "gone", text: "1" }, { kind: "added", text: "2" }]] }] });
});

test("bold is a change, and calling a group extra is not", () => {
  expect(diffRecipes(recipe(), recipe({ steps: [[{ text: "Boil", bold: true }]] }))).toMatchObject({ change: "changed", parts: [] });
  expect(diffRecipes(recipe(), recipe({ groups: [{ name: null, items: ["Peas"], extra: true }] }))).toBeNull();
});

test("a new recipe and one that is gone", () => {
  expect(diffRecipes(undefined, recipe())).toMatchObject({ change: "added", title: "Soup" });
  expect(diffRecipes(recipe(), undefined)).toMatchObject({ change: "gone", title: "Soup" });
});
