import { describe, expect, test } from "vitest";
import { textOf } from "../shared/recipe.ts";
import { recipeOf } from "./parse.ts";
import { SAMPLES } from "./sample-recipes.ts";

const from = (body: string, photos = 1, richTextJSON?: unknown) => recipeOf({ id: "x", at: 0, zone: null, tags: [], photos, body, richTextJSON });
const sample = (id: string) => {
  const { body, photos } = SAMPLES.find((each) => each.id === id)!;
  return from(body, photos);
};

describe("a finished recipe", () => {
  const soup = sample("tomato-soup");

  test("comes apart into its sections", () => {
    expect(soup).toMatchObject({ title: "Weeknight Tomato Soup", yields: "4 Servings", intro: [], missing: [], standing: "complete" });
    expect(soup.groups).toHaveLength(1);
    expect(soup.groups[0]!.items).toHaveLength(7);
    expect(soup.steps).toHaveLength(5);
    expect(soup.notes.map(textOf)).toEqual(["Freezes well without the cream."]);
  });

  test("keeps the bold amounts in its steps", () => {
    expect(soup.steps[0]).toEqual([{ text: "Warm " }, { text: "2 tablespoons olive oil", bold: true }, { text: " in a heavy pot over medium heat." }]);
  });
});

describe("what is missing", () => {
  test.each([
    ["skillet-hash", ["photo"], "photo"],
    ["bean-chili", ["directions"], "partial"],
    ["bare-0", ["ingredients", "directions"], "empty"],
    ["untitled", ["title", "ingredients", "directions"], "empty"],
  ])("%s", (id, missing, standing) => {
    expect(sample(id)).toMatchObject({ missing, standing });
  });
});

describe("older shapes", () => {
  test("groups, with and without a colon", () => {
    expect(sample("oat-bars").groups.map(({ name, items }) => [name, items.length])).toEqual([["Filling", 3], ["Oat Crust", 4]]);
    expect(from("# A\nIngredients:\nCore\n- Beans").groups).toEqual([{ name: "Core", items: ["Beans"] }]);
  });

  test("tips under the ingredients are notes", () => {
    const chili = sample("bean-chili");
    expect(chili.groups[0]!.items).toHaveLength(5);
    expect(chili.notes.map(textOf)).toEqual(["Better the next day"]);
  });

  test("a bullet pasted inside a bullet goes", () => {
    expect(sample("skillet-hash").groups[0]!.items[0]).toBe("1 lb potatoes, cubed");
  });

  test("ingredients with no list are one to a line", () => {
    expect(from("# A\nIngredients:\nBeans\nRice").groups).toEqual([{ name: null, items: ["Beans", "Rice"] }]);
  });

  test("an empty yield is none, and not the title", () => {
    expect(from("# Soup\n*Yields:*")).toMatchObject({ title: "Soup", yields: null });
    expect(from("Yields: 2")).toMatchObject({ title: null, yields: "2" });
  });

  test("escaped Markdown reads as typed", () => {
    expect(from("# A\nIngredients:\n- 1 cup sugar \\(packed\\)\\*").groups[0]!.items).toEqual(["1 cup sugar (packed)*"]);
  });
});

test("rich text goes before the Markdown beside it", () => {
  const line = (text: string, style: object) => ({ text, attributes: { line: style } });
  const rich = { contents: [line("Toast\n", { header: 1 }), { embeddedObjects: [{ type: "horizontalRuleLine" }] }, line("Ingredients:\n", { header: 6 }), line("Bread\n", { listStyle: "bulleted" }), line("Directions:\n", { header: 6 }), line("Toast the bread.", { listStyle: "numbered" }), { embeddedObjects: [{ type: "photo" }] }] };
  for (const given of [rich, JSON.stringify(rich)]) expect(from("# Stale", 1, given)).toMatchObject({ title: "Toast", groups: [{ name: null, items: ["Bread"] }], steps: [[{ text: "Toast the bread." }]], standing: "complete" });
});

test("a plain line under a step belongs to it", () => {
  expect(from("# A\nDirections:\n1. Mix.\nGently.\n2. Bake.").steps.map(textOf)).toEqual(["Mix.\nGently.", "Bake."]);
});
