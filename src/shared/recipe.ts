// A recipe as Field Recipes understands it, read out of a Day One entry by
// src/server/parse.ts. The house format is a title, an optional yield, the
// ingredients, the directions, any notes, and a photo.

export type Run = { text: string; bold?: true; italic?: true };
export type Line = Run[];
// Ingredients under a line of their own, such as "Oat Crumble Topping:".
export type Group = { name: string | null; items: string[] };

export type Part = "title" | "ingredients" | "directions" | "photo";
// Where a recipe stands on the shelf. Notes are optional, so a recipe without
// them is still complete.
export type Standing = "empty" | "partial" | "photo" | "complete";

export type Recipe = {
  id: string;
  // When the entry is dated, in ms, and the zone it was written in.
  at: number;
  zone: string | null;
  title: string | null;
  // "4 Servings"
  yields: string | null;
  // Anything else written above the ingredients.
  intro: Line[];
  groups: Group[];
  steps: Line[];
  notes: Line[];
  photos: number;
  tags: string[];
  missing: Part[];
  standing: Standing;
};

export const textOf = (line: Line): string => line.map((run) => run.text).join("");

// Every ingredient in order. A check names one by its place in this list.
export const itemsOf = (recipe: Pick<Recipe, "groups">): string[] => recipe.groups.flatMap((group) => group.items);

export function standingOf(missing: readonly Part[]): Standing {
  if (missing.includes("ingredients") && missing.includes("directions")) return "empty";
  if (missing.length === 0) return "complete";
  return missing.every((part) => part === "photo") ? "photo" : "partial";
}
