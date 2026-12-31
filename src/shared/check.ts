import type { Recipe } from "./recipe.ts";

// Words in a step that use an ingredient, as a stretch of its text.
export type Use = { step: number; at: number; end: number };
export type Unlisted = { name: string; step: number; at: number; end: number };

// Both ways through a recipe: where each ingredient goes, and what the
// directions call for that the list never mentions.
//   name:   matched on words alone, on this PC. It cannot tell what is
//           unlisted, and "season to taste" means nothing to it.
//   claude: read by Claude, then held to the recipe's own words.
export type Check = {
  by: "name" | "claude";
  // When Claude read it, in ms.
  at: number | null;
  // One for each of itemsOf(recipe).
  uses: Use[][];
  unlisted: Unlisted[];
};

export type Shelved = Recipe & { check: Check | null };

export type Journal = { id: string; name: string };
export type Shelf = {
  journal: Journal | null;
  // The journals to choose from, when none is called Recipes.
  choices: Journal[];
  recipes: Shelved[];
};
// What went wrong, in words for the page. `claude` when signing in to Claude
// would fix it.
export type Problem = { error: string; fix?: "claude" };

// The ingredients a check found no use for.
export const unusedIn = (check: Check): number[] => check.uses.flatMap((uses, i) => (uses.length === 0 ? [i] : []));
// How many things to put right.
export const findingsIn = (check: Check): number => unusedIn(check).length + check.unlisted.length;
