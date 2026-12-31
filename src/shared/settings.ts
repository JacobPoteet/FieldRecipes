import { z } from "zod";

// What the settings page changes, kept in settings.json. Each one falls back by
// itself, so an old file or a bad value never costs the rest.
export const SORTS = ["status", "date", "name"] as const;
export type Sort = (typeof SORTS)[number];

export const settings = z.object({
  journal: z.string().nullable().catch(null),
  sort: z.enum(SORTS).catch("status"),
  reversed: z.boolean().catch(false),
  // Sync as the app opens, so that it can say whether the two match.
  syncOnOpen: z.boolean().catch(true),
  // Ingredient groups that are only ideas: what is in one need not be used.
  extras: z.array(z.string()).catch(["Extras", "Optional", "Ideas"]),
});
export type Settings = z.infer<typeof settings>;

export const settingsChange = z
  .strictObject({ journal: z.string().min(1).max(200), sort: z.enum(SORTS), reversed: z.boolean(), syncOnOpen: z.boolean(), extras: z.array(z.string().trim().min(1).max(60)).max(30) })
  .partial();
export type SettingsChange = z.infer<typeof settingsChange>;
