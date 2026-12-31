import { describe, expect, test } from "vitest";
import { findByName, namesOf } from "./match.ts";
import type { Group } from "./recipe.ts";

const recipe = (items: string[] | Group[], ...steps: string[]) => ({
  groups: typeof items[0] === "string" ? [{ name: null, items: items as string[] }] : (items as Group[]),
  steps: steps.map((text) => [{ text }]),
});
const unused = (items: string[] | Group[], ...steps: string[]) => {
  const made = recipe(items, ...steps);
  const all = made.groups.flatMap((group) => group.items);
  return findByName(made).flatMap((uses, i) => (uses.length === 0 ? [all[i]] : []));
};
const main = (item: string) => namesOf(item).filter((name) => name.main).map((name) => name.words.join(" "));

describe("what an ingredient goes by", () => {
  test.each([
    ["1 3/4 cups all-purpose flour", ["all purpose flour"]],
    ["2 large eggs", ["egg"]],
    ["8 tablespoons (1 stick) unsalted butter, melted and cooled slightly", ["butter"]],
    ["1 chicken cut-up, or 6 boneless skinless thighs", ["chicken"]],
    ["Butter or olive oil", ["butter", "olive oil"]],
    ["2 cups half-and-half", ["halfandhalf"]],
    ["Potatoes - add to cook before any liquids. Takes so much longer", ["potato"]],
    ["2 poached or fried eggs to top", ["egg"]],
    ["zest from 1 lemon", ["zest lemon"]],
    ["Jalapeño", ["jalapeno"]],
  ])("%s", (item, names) => {
    expect(main(item)).toEqual(names);
  });

  test("a line of nothing but preparation still has a name", () => {
    expect(namesOf("Salt to taste")).toHaveLength(1);
    expect(namesOf("Fresh ground")).toHaveLength(1);
  });
});

describe("where it is used", () => {
  test("says which words of which step", () => {
    const [flour] = findByName(recipe(["2 cups flour"], "Heat the oven.", "Whisk the flour."));
    expect(flour).toEqual([{ step: 1, at: 10, end: 15, whole: true }]);
  });

  test("an ingredient no step mentions is unused", () => {
    expect(unused(["Carrots", "Peas"], "Add the peas.")).toEqual(["Carrots"]);
  });

  test("part of a name will do", () => {
    expect(unused(["Kidney beans", "1 tsp vanilla extract", "Cheddar cheese"], "Add beans and vanilla.", "Top with cheese.")).toEqual([]);
  });

  test("the onion is not the onion powder, and chicken is not its broth", () => {
    expect(unused(["1 onion", "1 tsp onion powder"], "Fry the onion.")).toEqual(["1 tsp onion powder"]);
    expect(unused(["4 chicken thighs", "2 cups chicken broth"], "Brown the chicken.")).toEqual(["2 cups chicken broth"]);
  });

  test("a color says nothing alone", () => {
    expect(unused(["1/2 cup brown sugar"], "Bake until brown.")).toEqual(["1/2 cup brown sugar"]);
  });

  test("spices, vegetables and noodles stand for their own", () => {
    expect(unused(["Paprika", "Cayenne", "Beef"], "Add the spices.")).toEqual(["Beef"]);
    expect(unused(["Zucchini", "Penne"], "Cook the noodles and the veggies.")).toEqual([]);
  });

  const pie: Group[] = [{ name: "Berry Filling", items: ["Berries", "Sugar"] }, { name: "Topping", items: ["Oats", "Butter"] }];
  test("all ingredients means the group a step names, or every one", () => {
    expect(unused(pie, "Make the berry filling by combining all ingredients.")).toEqual(["Oats", "Butter"]);
    expect(unused(pie, "Combine all ingredients.")).toEqual([]);
  });

  test("what a group made is no second use of it", () => {
    const [berries] = findByName(recipe(pie, "Mix the berries and sugar.", "Spread the berry filling over the rest."));
    expect(berries!.map(({ step }) => step)).toEqual([0, 1]);
    const [, , oats] = findByName(recipe(pie, "Mix the oats and butter.", "Add the topping and the rest."));
    expect(oats!.map(({ step }) => step)).toEqual([0]);
  });

  test("a bell pepper beside salt and pepper is still used", () => {
    expect(unused(["1 bell pepper", "Salt and pepper"], "Brown the pepper.")).toEqual([]);
  });

  test("a second ingredient after a comma counts", () => {
    expect(unused(["Rosemary, thyme"], "Add the thyme.")).toEqual([]);
  });

  test("accents and half and half keep their places", () => {
    const [cream, pepper] = findByName(recipe(["Half-and-half", "Jalapeño"], "Stir in half and half with the jalapeños."));
    expect(cream![0]).toMatchObject({ at: 8 });
    expect("Stir in half and half with the jalapeños.".slice(pepper![0]!.at, pepper![0]!.end)).toBe("jalapeños");
  });
});
