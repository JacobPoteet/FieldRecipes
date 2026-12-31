import { expect, test } from "vitest";
import { applied } from "../shared/tidy.ts";
import { holdSorted, holdTidied } from "./scribe.ts";

const none = { title: "", yields: "", ingredients: [], steps: [], notes: [] };

test("sorting keeps only his words and numbers, and loses none of his lines", () => {
  const rough = "moms rolls\n2 cups flour, a packet of yeast\nmix it, let it rise an hour. bake til golden\nshe always doubled this";
  const held = holdSorted(none, rough, {
    title: "Moms rolls",
    yields: "12 rolls",
    ingredients: ["2 cups flour", "a packet of yeast", "1 teaspoon salt"],
    steps: ["mix it", "let it rise an hour", "bake til golden at 375"],
    notes: [],
  });
  expect(held).toEqual({ title: "Moms rolls", yields: "", ingredients: ["2 cups flour", "a packet of yeast"], steps: ["mix it", "let it rise an hour"], notes: ["bake til golden", "she always doubled this"] });
});

test("what was filed already stays", () => {
  const filed = { ...none, title: "Rolls", steps: ["Mix it"] };
  const held = holdSorted(filed, "bake it", { ...none, title: "Bake", steps: ["bake it"] });
  expect(held).toMatchObject({ title: "Rolls", steps: ["bake it"], notes: ["Mix it"] });
});

const pie = { ...none, title: "Pie", ingredients: ["Crust:", "2 tbsp butter", "flour"], steps: ["wisk it", "roll it out and then bake it"], notes: ["good cold"] };
const said = (part: "ingredient" | "step" | "note" | "title", number: number, ...to: string[]) => ({ part, number, to });
const kept = (...changes: ReturnType<typeof said>[]) => holdTidied(pie, { changes, questions: [] }).changes.map(({ from, to, small }) => [from, to.join(" / "), small]);

test("a small correction goes in, and a rewording or a split waits", () => {
  expect(kept(said("ingredient", 2, "2 tablespoons butter"), said("step", 1, "Whisk it."), said("step", 2, "Roll it out.", "Bake it."), said("note", 1, "Serve chilled"))).toEqual([
    ["2 tbsp butter", "2 tablespoons butter", true],
    ["wisk it", "Whisk it.", true],
    ["roll it out and then bake it", "Roll it out. / Bake it.", false],
    ["good cold", "Serve chilled", false],
  ]);
});

test("no new number, no lost line, no lost group, and one say for each line", () => {
  expect(kept(said("ingredient", 3, "2 cups flour"), said("ingredient", 1, "Crust"), said("ingredient", 9, "x"), said("step", 1), said("note", 1, "good", "cold"), said("title", 1, "Pie"))).toEqual([]);
  expect(kept(said("step", 1, "Whisk it"), said("step", 1, "Beat it"))).toHaveLength(1);
});

test("a question points at its line only when there is one", () => {
  const { questions } = holdTidied(pie, { changes: [], questions: [{ part: "step", number: 2, question: "How hot?" }, { part: "ingredient", number: null, question: "How much flour?" }, { part: "note", number: 7, question: "Which?" }, { part: "note", number: 1, question: " " }] });
  expect(questions).toEqual([{ field: "steps", place: 1, question: "How hot?" }, { field: "ingredients", place: null, question: "How much flour?" }, { field: "notes", place: null, question: "Which?" }]);
});

test("a change finds its line after it moved, and leaves one that was rewritten", () => {
  const change = { field: "steps" as const, place: 1, from: "roll it out and then bake it", to: ["Roll it out.", "Bake it."] };
  expect(applied({ ...pie, steps: ["new", "wisk it", change.from] }, change).steps).toEqual(["new", "wisk it", "Roll it out.", "Bake it."]);
  expect(applied({ ...pie, steps: ["roll it"] }, change).steps).toEqual(["roll it"]);
  expect(applied(pie, { field: "title", place: 0, from: "Pie", to: ["Good Pie"] }).title).toBe("Good Pie");
});
