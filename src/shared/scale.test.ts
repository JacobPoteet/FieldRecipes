import { expect, test } from "vitest";
import { scaleItem, scaleRecipe, scaleStep, scaleYield, type Scale } from "./scale.ts";

test.each<[string, Scale, string]>([
  ["1 3/4 cups flour", 2, "3 1/2 cups flour"],
  ["1-1/2 cups flour", 2, "3 cups flour"],
  ["½ cup cream", 2, "1 cup cream"],
  ["1/2 cup cream", 3, "1 1/2 cups cream"],
  ["1½ cups milk", 0.5, "3/4 cup milk"],
  ["1/3 cup sugar", 1.5, "1/2 cup sugar"],
  ["2-3 cloves garlic", 2, "4-6 cloves garlic"],
  ["1/2 to 1 cup water", 2, "1 to 2 cups water"],
  ["1.5 lb beef", 2, "3 lb beef"],
  ["125 g butter", 1.5, "187.5 g butter"],
  ["1 cup plus 2 tablespoons flour", 2, "2 cups plus 4 tablespoons flour"],
  ["3 eggs", 0.5, "1 1/2 eggs"],
  ["1 yellow onion (about 1 cup)", 2, "2 yellow onion (about 2 cups)"],
])("%j times %d is %j", (item, by, to) => {
  expect(scaleItem(item, by)).toBe(to);
});

test.each([
  ["1 can (28 oz) crushed tomatoes", "2 cans (28 oz) crushed tomatoes"],
  ["2 (14 oz) cans beans", "4 (14 oz) cans beans"],
  ["1 8 oz package cream cheese", "2 8 oz package cream cheese"],
  ["28 oz can tomatoes", "2 × 28 oz can tomatoes"],
  ["4 chicken breasts (6 oz each)", "8 chicken breasts (6 oz each)"],
  ["1 lb 80/20 beef", "2 lb 80/20 beef"],
  ["1/2-inch ginger", "2 × 1/2-inch ginger"],
  ["Half an onion", "2 × Half an onion"],
  ["2 pears, or 6 plums", "4 pears, or 12 plums"],
  ["1 big or two small pears", "2 × 1 big or two small pears"],
  ["1 cup (2 sticks/225 g) butter", "2 cups (4 sticks/450 g) butter"],
  ["1/2 cup (120 ml) canola oil", "1 cup (240 ml) canola oil"],
  ["1 stick (1/2 cup) butter", "2 sticks (1/2 cup) butter"],
  ["Juice of 1 lime", "2 × Juice of 1 lime"],
  ["Pinto beans 2x", "2 × Pinto beans 2x"],
  ["Cumin -1/4 cup +", "Cumin -1/2 cup +"],
  ["1 Tablespoon oil", "2 Tablespoons oil"],
  ["9-inch pie crust", "2 × 9-inch pie crust"],
])("%j doubled keeps its sizes: %j", (item, to) => {
  expect(scaleItem(item, 2)).toBe(to);
});

test.each(["Onions", "2% milk", "80/20 beef", "Salt and pepper", "Anything green"])("%j has no amount to double", (item) => {
  expect(scaleItem(item, 2)).toBe(item);
});

test("a step scales its amounts, and keeps its times, heat, pans and pieces", () => {
  const step = "Heat the oven to 350 degrees. Fry 2 onions and 1 tablespoon oil in a 9-inch pan for 8-10 minutes, cut into 4 pieces, then bake at 425 in 2 bowls for 1 hour";
  expect(scaleStep([{ text: step }], 2, [step.indexOf("onions"), step.indexOf("oil")])).toEqual([{ text: step.replace("2 onions", "4 onions").replace("1 tablespoon", "2 tablespoons") }]);
});

test("a share of something and the size of a dish stay as they are", () => {
  for (const step of ["Spread ½ of the sauce", "Top with 1/3 of cheese", "Grease a 1-1/2 quart baking dish", "Use an 8x8 (or 4 cup) baking dish", "Cover with 2 inches of water"]) expect(scaleStep([{ text: step }], 2, [step.length - 5])).toEqual([{ text: step }]);
});

test("an amount keeps its bold, wherever the bold ends", () => {
  expect(scaleStep([{ text: "Add " }, { text: "1", bold: true }, { text: " cup broth and " }, { text: "½ cup rice", bold: true }], 2, [])).toEqual([{ text: "Add " }, { text: "2", bold: true }, { text: " cups broth and " }, { text: "1 cup rice", bold: true }]);
});

test("a yield scales, and the size of what it makes does not", () => {
  expect(["4 Servings", "12-16 cookies", "Serves 4", "Two 9-inch pies", "2 pints (16 servings)", "1 9 inch pie"].map((yields) => scaleYield(yields, 2))).toEqual(["8 Servings", "24-32 cookies", "Serves 8", "2 × Two 9-inch pies", "4 pints (32 servings)", "2 9 inch pie"]);
});

test("a recipe scales all together, and once is the recipe itself", () => {
  const recipe = { yields: "4 Servings", groups: [{ name: null, items: ["2 onions", "Salt"] }], steps: [[{ text: "Chop 2 onions" }], [{ text: "Wait 2 days" }]] };
  expect(scaleRecipe(recipe, 1, [])).toBe(recipe);
  expect(scaleRecipe(recipe, 3, [[{ step: 0, at: 7 }], []])).toEqual({ yields: "12 Servings", groups: [{ name: null, items: ["6 onions", "Salt"] }], steps: [[{ text: "Chop 6 onions" }], [{ text: "Wait 2 days" }]] });
});
