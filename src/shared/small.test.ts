import { expect, test } from "vitest";
import { isSmall } from "./small.ts";

test.each([
  ["Wisk the eggs", "Whisk the eggs"],
  ["2 tbsp butter", "2 tablespoons butter"],
  ["2 T butter", "2 tablespoons butter"],
  ["1 1/2 lb beef", "1½ pounds beef"],
  ["add onions, garlic and spices", "Add onions, garlic, and spices."],
  ["Let simmer for a 20 minutes", "Let simmer for 20 minutes"],
  ["Heat teh oven", "Heat the oven"],
  ["Preheat oven", "Pre-heat the oven"],
])("%j to %j goes in", (from, to) => expect(isSmall(from, to)).toBe(true));

test.each([
  ["2 tbsp butter", "3 tablespoons butter"],
  ["2 t salt", "2 tablespoons salt"],
  ["Add butter", "Add 2 tablespoons butter"],
  ["Do not cook as if you are browning ground beef", "Do not brown the beef like ground beef"],
  ["Chuck it all in the pot", "Combine all ingredients in the pot"],
  ["Cook the beef", "Cook the beef thoroughly"],
  ["Add the salt", "Add the malt"],
  ["Add ham", "Add jam"],
  ["Bake it", "Bake it at 350"],
  ["Stir in the salt", "Stir in the malt vinegar"],
])("%j to %j waits", (from, to) => expect(isSmall(from, to)).toBe(false));
