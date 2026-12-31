import { z } from "zod";
import { amountBefore } from "./amounts.ts";
import { findByName } from "./match.ts";
import { itemsOf, standingOf, textOf, type Group, type Line, type Part, type Recipe, type Run } from "./recipe.ts";
import { isNamed } from "./settings.ts";

// A recipe being written here, before Day One has it. Every list is a line to
// an ingredient, step or note. An ingredient line that ends in a colon names
// the group under it, and **stars** make bold, as in Day One.

const line = z.string().max(5000);
const lines = z.array(line).max(500);
export const fields = z.object({ title: line, yields: line, ingredients: lines, steps: lines, notes: lines });
export type Fields = z.infer<typeof fields>;

export const answered = z.object({ question: line, answer: line });
export type Answered = z.infer<typeof answered>;

export const DRAFT_ID = /^[0-9A-F]{32}$/;
export const draft = fields.extend({
  // The id its entry will have, so that sending it twice still makes one.
  id: z.string().regex(DRAFT_ID),
  // The entry it finishes, for one from the backlog.
  of: z.string().max(200).nullable(),
  // When it was begun and last changed, in ms.
  at: z.number(),
  edited: z.number(),
  // What was typed or pasted before it was sorted into place.
  rough: z.string().max(100_000),
  tags: z.array(z.string().min(1).max(100)).max(50),
  // The name of its file beside the draft.
  photo: z.string().regex(/^[\w.-]{1,120}$/).nullable(),
  // How many photos the entry it finishes has already.
  photos: z.number().default(0),
  // Questions answered so far. One he passed over has an empty answer, so that
  // it is not asked again.
  talk: z.array(answered).max(200),
  // When he called it finished, for one that waits to go into its entry.
  ready: z.number().nullable().default(null),
  // When it was thrown away or handed to Day One. It is kept either way.
  discarded: z.number().nullable(),
  sent: z.number().nullable(),
});
export type Draft = z.infer<typeof draft>;

export function newDraft(id: string, now: number, tags: string[]): Draft {
  return { id, of: null, at: now, edited: now, rough: "", title: "", yields: "", ingredients: [], steps: [], notes: [], tags, photo: null, photos: 0, talk: [], ready: null, discarded: null, sent: null };
}

export const isBlank = ({ title, yields, ingredients, steps, notes, rough, photo }: Draft): boolean => ![title, yields, rough, ...ingredients, ...steps, ...notes].some((text) => text.trim()) && !photo;

const isGroup = (text: string) => /:\s*$/.test(text) && text.trim().length > 1;
const kept = (list: readonly string[]) => list.map((text) => text.replace(/\s+/g, " ").trim()).filter(Boolean);

const INLINE = /\*\*(?=\S)(.+?)(?<=\S)\*\*|(?<![*\p{L}\p{N}])\*(?=[^\s*])(.+?)(?<=[^\s*])\*(?![*\p{L}\p{N}])/gu;
export function lineOf(text: string): Line {
  const line: Line = [];
  let from = 0;
  for (const match of text.matchAll(INLINE)) {
    if (match.index > from) line.push({ text: text.slice(from, match.index) });
    line.push(match[1] !== undefined ? { text: match[1], bold: true } : { text: match[2]!, italic: true });
    from = match.index + match[0].length;
  }
  if (from < text.length) line.push({ text: text.slice(from) });
  return line;
}

// The recipe as it will read once it is an entry.
export function recipeOfDraft(from: Draft, extras: readonly string[] = []): Recipe {
  const groups: Group[] = [];
  for (const text of kept(from.ingredients)) {
    if (isGroup(text)) {
      const name = text.replace(/\s*:$/, "");
      groups.push({ name, items: [], ...(isNamed(name, extras) && { extra: true as const }) });
    } else if (groups.length === 0) groups.push({ name: null, items: [text] });
    else groups.at(-1)!.items.push(text);
  }
  const steps = kept(from.steps).map(lineOf);
  const [title] = kept([from.title]);
  const missing: Part[] = [];
  if (!title) missing.push("title");
  if (groups.every(({ items }) => items.length === 0)) missing.push("ingredients");
  if (steps.length === 0) missing.push("directions");
  const photos = from.photos + (from.photo ? 1 : 0);
  if (photos === 0) missing.push("photo");
  return {
    id: from.id,
    at: from.at,
    zone: null,
    title: title ?? null,
    yields: kept([from.yields])[0] ?? null,
    intro: [],
    groups,
    steps: withAmounts(groups, steps),
    notes: kept(from.notes).map(lineOf),
    photos,
    tags: from.tags,
    missing,
    standing: standingOf(missing),
  };
}

// The house format has amounts in bold in the directions: "Add **2 cups
// broth**". A step with bold of its own is left as it is.
function withAmounts(groups: Group[], steps: Line[]): Line[] {
  const uses = findByName({ groups, steps }).flat();
  return steps.map((line, step) => {
    if (line.length !== 1 || line[0]!.bold || line[0]!.italic) return line;
    const { text } = line[0]!;
    const spans = uses.flatMap((use) => {
      const at = use.step === step ? amountBefore(text, use.at) : null;
      return at === null ? [] : [{ at, end: use.end }];
    });
    const cut: Run[] = [];
    let from = 0;
    for (const { at, end } of spans.sort((a, b) => a.at - b.at || b.end - a.end)) {
      if (at < from) continue;
      if (at > from) cut.push({ text: text.slice(from, at) });
      cut.push({ text: text.slice(at, end), bold: true });
      from = end;
    }
    if (from < text.length) cut.push({ text: text.slice(from) });
    return cut;
  });
}

// The entry's words, in the house format and Day One's Markdown.
export function bodyOf(from: Draft): string {
  const recipe = recipeOfDraft(from);
  const bullets = (texts: readonly string[]) => texts.map((text) => `- ${text}`).join("\n");
  const parts = [
    [recipe.title && `# ${plain(recipe.title)}`, recipe.yields && `*Yields: ${plain(recipe.yields)}*`].filter(Boolean).join("\n"),
    itemsOf(recipe).length > 0 && `###### Ingredients:\n${recipe.groups.map(({ name, items }) => [name && `${plain(name)}:`, bullets(items.map(plain))].filter(Boolean).join("\n")).join("\n\n")}`,
    recipe.steps.length > 0 && `###### Directions:\n${recipe.steps.map((line, i) => `${i + 1}. ${markdownOf(line)}`).join("\n")}`,
    recipe.notes.length > 0 && `###### Notes:\n${bullets(recipe.notes.map(markdownOf))}`,
  ];
  return `${parts.filter(Boolean).join("\n\n---\n\n")}\n`;
}

const markdownOf = (line: Line): string => line.map(({ text, bold, italic }, i) => wrapped(i === 0 ? plain(text) : escaped(text), bold ? "**" : italic ? "*" : "")).join("");
function wrapped(text: string, mark: string): string {
  const [, before, words, after] = /^(\s*)(.*?)(\s*)$/s.exec(text)!;
  return mark && words ? `${before}${mark}${words}${mark}${after}` : text;
}
const escaped = (text: string) => text.replace(/[\\`*_[\]<>~|]/g, "\\$&");
// At the start of a line these would begin a heading or a list.
const plain = (text: string) => escaped(text).replace(/^(\s*)([#+-])/, "$1\\$2").replace(/^(\s*\d+)([.)])(?=\s)/, "$1\\$2");

// An entry already in Day One as a draft to finish.
export function draftOf(recipe: Recipe, id: string, now: number): Draft {
  const text = (line: Line) => line.map(({ text, bold, italic }) => wrapped(text.replace(/\n/g, " "), bold ? "**" : italic ? "*" : "")).join("");
  return {
    ...newDraft(id, now, recipe.tags),
    of: recipe.id,
    photos: recipe.photos,
    title: recipe.title ?? "",
    yields: recipe.yields ?? "",
    ingredients: recipe.groups.flatMap(({ name, items }) => [...(name ? [`${name}:`] : []), ...items]),
    steps: recipe.steps.map(text),
    notes: [...recipe.intro, ...recipe.notes].map(text),
  };
}

export const wordsOf = (from: Fields): string => [from.title, from.yields, ...from.ingredients, ...from.steps, ...from.notes].join("\n");
export const sameLine = (a: string, b: string): boolean => textOf(lineOf(a)) === textOf(lineOf(b));
