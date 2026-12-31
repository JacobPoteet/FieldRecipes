import { standingOf, textOf, type Group, type Line, type Part, type Recipe } from "../shared/recipe.ts";
import { blocksOf, type Block } from "./blocks.ts";

// Sorts an entry's lines into a recipe. The headings are what Jacob types,
// "Ingredients:" and "Directions:", and older entries put "Notes:" or "Tips:"
// under the ingredients without a heading's size, so a line that says only one
// of those words starts that part whatever it looks like.

export type RawEntry = { id: string; at: number; zone: string | null; tags: string[]; photos: number; body?: unknown; richTextJSON?: unknown };

type Section = "top" | "ingredients" | "directions" | "notes";
const SECTIONS: readonly [RegExp, Section][] = [
  [/^ingredients?$/i, "ingredients"],
  [/^(directions?|instructions?|method|steps|preparation)$/i, "directions"],
  [/^(notes?|tips?)$/i, "notes"],
];
const YIELD = /^(?:yields?|serves|servings|makes)\b[\s:]*(.*)$/i;

// `extras` names the ingredient groups that are only ideas.
export function recipeOf(entry: RawEntry, extras: readonly string[] = []): Recipe {
  const parts: Record<Section, Block[]> = { top: [], ingredients: [], directions: [], notes: [] };
  let section: Section = "top";
  for (const block of blocksOf(entry)) {
    if (block.kind === "rule") continue;
    const started = sectionOf(textOf(block.line));
    if (started) section = started;
    else parts[section].push(block);
  }

  const top = parts.top.map(({ line }) => trimmed(line));
  const yieldAt = top.findIndex((line) => YIELD.test(textOf(line)));
  // The template leaves "Yields:" with nothing after it until someone fills it.
  const yields = (yieldAt >= 0 && YIELD.exec(textOf(top[yieldAt]!))![1]) || null;
  const rest = top.filter((_, i) => i !== yieldAt);
  // The first line names the recipe, unless it is the yield.
  const title = yieldAt === 0 ? null : (rest[0] && textOf(rest[0])) || null;

  const groups = groupsOf(parts.ingredients).map((group): Group => (group.name && isOne(group.name, extras) ? { ...group, extra: true } : group));
  const steps = stepsOf(parts.directions);
  const missing: Part[] = [];
  if (!title) missing.push("title");
  if (groups.every((group) => group.items.length === 0)) missing.push("ingredients");
  if (steps.length === 0) missing.push("directions");
  if (entry.photos === 0) missing.push("photo");

  return {
    id: entry.id,
    at: entry.at,
    zone: entry.zone,
    title,
    yields,
    intro: title ? rest.slice(1) : rest,
    groups,
    steps,
    notes: parts.notes.map(({ line }) => trimmed(line)),
    photos: entry.photos,
    tags: entry.tags,
    missing,
    standing: standingOf(missing),
  };
}

// "Extra" and "Extras:" are the same name.
function isOne(name: string, names: readonly string[]): boolean {
  const bare = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/s$/, "");
  return names.some((each) => bare(each) === bare(name));
}

function sectionOf(text: string): Section | null {
  const words = text.trim().replace(/\s*:$/, "");
  return SECTIONS.find(([named]) => named.test(words))?.[1] ?? null;
}

// Entries pasted from a document keep its own bullet inside Day One's.
function trimmed(line: Line): Line {
  const runs = line.map((run) => ({ ...run, text: run.text.replace(/[\s\u00a0]+/g, " ") }));
  if (runs[0]) runs[0].text = runs[0].text.replace(/^\s*[•·▪◦‣]?\s*/, "");
  const last = runs.at(-1);
  if (last) last.text = last.text.trimEnd();
  return runs.filter((run) => run.text !== "");
}

// A line that ends in a colon names the ingredients after it, and so does a
// plain line right above a list. With no list at all, each line is one.
function groupsOf(blocks: readonly Block[]): Group[] {
  const listed = blocks.some(({ kind }) => kind === "item");
  const groups: Group[] = [];
  blocks.forEach(({ kind, line }, i) => {
    const text = textOf(trimmed(line));
    if (!text) return;
    const names = kind !== "item" && (text.endsWith(":") || kind === "heading" || (listed && blocks[i + 1]?.kind === "item" && !/^[\d½¼¾⅓⅔⅛]/.test(text)));
    if (names) groups.push({ name: text.replace(/\s*:$/, ""), items: [] });
    else if (groups.length === 0) groups.push({ name: null, items: [text] });
    else groups.at(-1)!.items.push(text);
  });
  return groups;
}

// One step to a list item. A plain line under a step belongs to it.
function stepsOf(blocks: readonly Block[]): Line[] {
  const steps: Line[] = [];
  let under = false;
  for (const { kind, line } of blocks) {
    const words = trimmed(line);
    if (words.length === 0) continue;
    if (kind === "text" && under) steps.at(-1)!.push({ text: "\n" }, ...words);
    else steps.push(words);
    under = kind === "item";
  }
  return steps;
}
