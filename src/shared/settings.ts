import { z } from "zod";

// What the settings page changes, kept in settings.json. Each one falls back by
// itself, so an old file or a bad value never costs the rest.
export const SORTS = ["status", "date", "name", "source"] as const;
export type Sort = (typeof SORTS)[number];

export const settings = z.object({
  journal: z.string().nullable().catch(null),
  sort: z.enum(SORTS).catch("status"),
  reversed: z.boolean().catch(false),
  // Sync when the app opens and when he comes back to it, so that it can say
  // whether the two match.
  autoSync: z.boolean().catch(true),
  // Ingredient groups that are only ideas: what is in one need not be used.
  hideExtras: z.boolean().catch(false),
  // Firelight that holds still.
  calm: z.boolean().catch(false),
  // On every new recipe, and the ones that say where a recipe is from.
  always: z.array(z.string()).catch(["#Recipe"]),
  sources: z.array(z.string()).catch(["#MomsRecipe", "#WebRecipe", "#BookRecipe", "#MyRecipe"]),
  extras: z.array(z.string()).catch(["Extras", "Optional", "Ideas"]),
});
export type Settings = z.infer<typeof settings>;

const tags = z.array(z.string().regex(/^#\S+$/).max(100)).max(30);
export const settingsChange = z
  .strictObject({ journal: z.string().min(1).max(200), sort: z.enum(SORTS), reversed: z.boolean(), autoSync: z.boolean(), hideExtras: z.boolean(), calm: z.boolean(), always: tags, sources: tags, extras: z.array(z.string().trim().min(1).max(60)).max(30) })
  .partial();
export type SettingsChange = z.infer<typeof settingsChange>;

// "Extra" and "Extras:" are the same name.
const bare = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/s$/, "");
export const isNamed = (name: string, names: readonly string[]): boolean => names.some((each) => bare(each) === bare(name));
export const without = (names: readonly string[], name: string): string[] => names.filter((each) => !isNamed(each, [name]));
