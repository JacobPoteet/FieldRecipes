import type { Draft } from "./draft.ts";
import { isExtra, itemsOf, textOf, type Recipe } from "./recipe.ts";
import type { Settings } from "./settings.ts";

// Words in a step that use an ingredient, as a stretch of its text.
export type Use = { step: number; at: number; end: number };
export type Unlisted = { name: string; step: number; at: number; end: number };

// Where in a recipe some words are: `place` counts from 0 within its part, and
// is 0 for the title.
export type Part = "title" | "item" | "step" | "note";
export type Spot = { part: Part; place: number; at: number; end: number };
// A misspelled word, or one that is plainly another word mistyped.
export type Slip = Spot & { fix: string };

// Both ways through a recipe: where each ingredient goes, and what the
// directions call for that the list never mentions.
//   name:   matched on words alone, on this PC. It cannot tell what is
//           unlisted or misspelled, and "season to taste" means nothing to it.
//   claude: read by Claude, then held to the recipe's own words.
export type Check = {
  by: "name" | "claude";
  // When Claude read it, in ms.
  at: number | null;
  // One for each of itemsOf(recipe).
  uses: Use[][];
  unlisted: Unlisted[];
  slips: Slip[];
};

// `fine` holds the keys of findings Jacob meant to leave as they are.
export type Shelved = Recipe & { check: Check | null; fine: string[] };

// The marks go on to the entry, which has the same id.
export type Drafted = Draft & { fine: string[] };

export type Journal = { id: string; name: string };
// How this PC's copy stands to Day One. `at` is when the recipes last came
// through a sync whole. The lists hold recipes changed here that Day One does
// not have yet: `waiting` for a sync, or `refused` by one. `known` is false when
// Day One's tool would not say.
export type Sync = { at: number | null; waiting: string[]; refused: string[]; known: boolean };
// `changed` counts the recipes that differ from the snapshot before it.
export type Snapshot = { id: string; at: number; name: string | null; by: "hand" | "app"; count: number; changed: number | null };

export type Tagged = { tags: string[]; sync: Sync };

export type Shelf = {
  settings: Settings;
  sync: Sync;
  // Recipes the sync just now brought in or changed.
  news: string[];
  journal: Journal | null;
  // The journals to choose from, when none is called Recipes.
  choices: Journal[];
  recipes: Shelved[];
  // Being written here, the last one touched first.
  drafts: Drafted[];
};
// What went wrong, in words for the page. `claude` when signing in to Claude
// would fix it, and `halts` when asking about another recipe would go the same.
export type Problem = { error: string; fix?: "claude"; halts?: true };

// Something to put right. `index` is the ingredient's place, or the finding's
// in its own list.
export type Finding = { kind: "unused" | "unlisted" | "slip"; index: number; key: string };

// The text a spot points into.
export function textAt(recipe: Recipe, { part, place }: Pick<Spot, "part" | "place">): string {
  if (part === "title") return recipe.title ?? "";
  if (part === "item") return itemsOf(recipe)[place] ?? "";
  const line = (part === "step" ? recipe.steps : recipe.notes)[place];
  return line ? textOf(line) : "";
}

// A finding is known by the words it is about, so that one marked as fine
// stays so when the recipe around it changes.
export function findingsOf(recipe: Recipe, check: Check): Finding[] {
  const key = (kind: Finding["kind"], words: string) => `${kind}:${words.toLowerCase().replace(/\s+/g, " ").trim()}`;
  const words = (spot: Spot) => textAt(recipe, spot).slice(spot.at, spot.end);
  const extra = isExtra(recipe);
  return [
    ...check.uses.flatMap((uses, index): Finding[] => (uses.length === 0 && !extra[index] ? [{ kind: "unused", index, key: key("unused", textAt(recipe, { part: "item", place: index })) }] : [])),
    ...check.unlisted.map((each, index): Finding => ({ kind: "unlisted", index, key: key("unlisted", words({ part: "step", place: each.step, at: each.at, end: each.end })) })),
    ...check.slips.map((slip, index): Finding => ({ kind: "slip", index, key: key("slip", words(slip)) })),
  ];
}

// The ones still to put right.
export const openIn = (recipe: Shelved): Finding[] => (recipe.check ? findingsOf(recipe, recipe.check).filter(({ key }) => !recipe.fine.includes(key)) : []);
