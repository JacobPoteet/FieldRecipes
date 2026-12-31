// Tags as he writes them, "#MomsRecipe". Day One allows anything, so a tag
// already in use is taken as it stands.

export const nameOfTag = (tag: string): string => tag.replace(/^#/, "");

// What was typed as a tag: the one it names, whatever its case, or a new one.
export function tagFrom(typed: string, known: readonly string[]): string | null {
  const words = typed.replace(/^[#\s]+/, "").split(/[\s,#]+/).filter(Boolean);
  if (words.length === 0) return null;
  const tag = `#${words.length === 1 ? words[0] : words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join("")}`.slice(0, 100);
  const same = (text: string) => nameOfTag(text).replace(/\s+/g, "").toLowerCase();
  return known.find((each) => same(each) === same(tag)) ?? tag;
}

// Every tag in use, the most used first.
export function tagsIn(recipes: readonly { tags: string[] }[]): { tag: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const { tags } of recipes) for (const tag of new Set(tags)) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  return [...counts].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

// Where a recipe is from: the first of the source tags it has.
export const sourceOf = (tags: readonly string[], sources: readonly string[]): string | null => sources.find((source) => tags.includes(source)) ?? null;
