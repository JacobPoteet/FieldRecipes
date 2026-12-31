import { expect, test } from "vitest";
import { recipeOf } from "../server/parse.ts";
import { bodyOf, draft as draftShape, draftOf, newDraft, recipeOfDraft, type Draft } from "./draft.ts";
import { textOf } from "./recipe.ts";

const ID = "0123456789ABCDEF0123456789ABCDEF";
const written = (change: Partial<Draft>): Draft => ({ ...newDraft(ID, 5, ["#Recipe"]), ...change });
const soup = written({
  title: "Potato Soup",
  yields: "4 bowls",
  ingredients: ["Core:", "2 lb potatoes", "4 cups broth", "", "Extras:", "Bacon - cook it first", "  1/2  cup cream "],
  steps: ["Peel 2 lb potatoes and add 4 cups warm broth.", "", "Simmer for 20 minutes with the potatoes, *gently*."],
  notes: ["Better the next day"],
});

test("reads in the house format, with amounts in bold", () => {
  expect(bodyOf(soup)).toBe(`# Potato Soup
*Yields: 4 bowls*

---

###### Ingredients:
Core:
- 2 lb potatoes
- 4 cups broth

Extras:
- Bacon \\- cook it first
- 1/2 cup cream

---

###### Directions:
1. Peel **2 lb potatoes** and add **4 cups warm broth**.
2. Simmer for 20 minutes with the potatoes, *gently*.

---

###### Notes:
- Better the next day
`.replace("\\-", "-"));
});

const same = (from: Draft) => {
  const [here, there] = [recipeOfDraft(from), recipeOf({ id: ID, at: 5, zone: null, tags: ["#Recipe"], photos: 0, body: bodyOf(from) })];
  const said = ({ title, yields, groups, steps, notes, missing }: typeof here) => ({ title, yields, groups, steps: steps.map(textOf), notes: notes.map(textOf), missing });
  expect(said(there)).toEqual(said(here));
};

test("the entry reads back as the page showed it", () => {
  same(soup);
  same(written({ title: "Only a title" }));
});

test("no character of his turns into formatting", () => {
  same(written({ title: "# 1 Chili *the* [good] one", yields: "1_2_3", ingredients: ["1. onion", "- dash", "salt* & <pepper>", "a_b_c `d`"], steps: ["2. Mix it all", "+ add | stir ~ rest", "# not a heading"], notes: ["\\ back", "* star"] }));
});

test("an entry becomes a draft and back without losing anything", () => {
  const recipe = recipeOf({ id: "e", at: 1, zone: null, tags: ["#MomsRecipe"], photos: 1, body: "# Pie\nFrom the fair\n\nIngredients:\nCrust:\n- 1 cup flour\n\nDirections:\n1. **Do not** knead.\n\nNotes:\n- Hot" });
  const draft = draftOf(recipe, ID, 9);
  expect(draft).toMatchObject({ of: "e", title: "Pie", ingredients: ["Crust:", "1 cup flour"], steps: ["**Do not** knead."], notes: ["From the fair", "Hot"], tags: ["#MomsRecipe"] });
  expect(recipeOfDraft(draft).steps).toEqual(recipe.steps);
});

test("a draft from before there was a backlog still opens", () => {
  const { photos: _, ready: __, ...old } = newDraft(ID, 1, []);
  expect(draftShape.parse(old)).toMatchObject({ photos: 0, ready: null });
});

test("one from the backlog needs no photo when its entry has one", () => {
  const recipe = recipeOf({ id: "e", at: 1, zone: null, tags: [], photos: 1, body: "# Pie" });
  expect(recipeOfDraft(draftOf(recipe, ID, 9)).missing).toEqual(["ingredients", "directions"]);
});

test("a colon ends a group's name, and extras stay extras", () => {
  expect(recipeOfDraft(soup, ["Extras"]).groups.map(({ name, extra }) => [name, extra])).toEqual([["Core", undefined], ["Extras", true]]);
});
