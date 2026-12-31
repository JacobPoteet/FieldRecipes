import { amountBefore, NUMBER } from "./amounts.ts";
import type { Line, Recipe } from "./recipe.ts";

// A recipe for more or fewer people. Only what is on the page changes, never
// the recipe. Times, heat and the sizes of pans and packages stay as they are.

export const SCALES = [0.5, 1, 1.5, 2, 3] as const;
export type Scale = (typeof SCALES)[number];

type Edit = { at: number; end: number; to: string };

const listed = (words: string) => new Set(words.split(" "));
const METRIC = listed("g gr gram grams kg kilogram kilograms ml milliliter milliliters l liter liters litre litres");
const PACKED = "can|jar|bag|box|package|pkg|packet|container|carton|bottle|tin|tub|block|stick";
// "A 2 quart baking dish" says which dish, not how much.
const DISH = /^\)?[\s-]+(?:(?:baking|casserole|glass|pyrex|round|square|oval|loaf|pie|sheet|shallow|deep|large|small|ovenproof|mixing|measuring|sauce)\s+)*(?:dish|casserole|pan|pot|bowl|skillet|saucepan|ramekin|mold|pyrex)(?:s|es)?\b/i;
const PLURALS: Record<string, string> = Object.fromEntries(
  "cup teaspoon tablespoon ounce pound gram quart pint gallon can jar bag package packet carton bottle clove stalk sprig stick head"
    .split(" ")
    .map((unit) => [unit, `${unit}s`])
    .concat([["bunch", "bunches"], ["box", "boxes"], ["pinch", "pinches"], ["dash", "dashes"]]),
);
const SINGULARS = Object.fromEntries(Object.entries(PLURALS).map(([one, many]) => [many, one]));
const UNITS = new Set([...METRIC, ...Object.keys(PLURALS), ...Object.keys(SINGULARS), ...listed("c tsp tsps tbsp tbsps tbs t oz lb lbs qt pt gal pkg")]);

const RANGE = String.raw`(?:${NUMBER})(?:\s*(?:-|–|to)\s*(?:${NUMBER}))?`;
// Not a size such as 9-inch or 8x8, not 2%, and not part of a longer number.
const AMOUNTS = new RegExp(String.raw`(?<![\d⁄.,\p{L}]|\d\s?/|[^\s]-)${RANGE}(?![\d%/⁄]|[.,]\d|\s?[x×]\s?\d|-)`, "gu");
const SIZE = /^\s*-?(?:inch|inches|in|cm|mm)\b/i;
const COUNTED = /(?:^|\bor )(?:an?|one|two|three|four|five|six|seven|eight|nine|ten|twelve|dozen|half|quarter|couple|few|handful|pinch|dash|splash|drizzle)\b/i;

// ½ as [1, 2], and 1.5 as [3, 2].
function parse(number: string): [number, number] {
  const mixed = /^(?:(\d+)[ -]?)?(\d+)\s*[/⁄]\s*(\d+)$/.exec(number.replace(/[¼½¾⅐-⅞]/, (one) => ` ${one.normalize("NFKC")}`).trim().replace(/\s+/g, " "));
  if (mixed) return [Number(mixed[1] ?? 0) * Number(mixed[3]) + Number(mixed[2]), Number(mixed[3])];
  const plain = /,\d{3}$/.test(number) ? number.replace(",", "") : number.replace(",", ".");
  const places = 10 ** (plain.split(".")[1]?.length ?? 0);
  return [Math.round(Number(plain) * places), places];
}

function scaled(number: string, by: Scale, decimal: boolean): { to: string; was: number; is: number } {
  const [top, bottom] = parse(number);
  const [was, is] = [top / bottom, (top / bottom) * by];
  if (decimal || /\d[.,]\d/.test(number)) return { to: String(Math.round(is * 100) / 100), was, is };
  let [up, down] = [top * by * 2, bottom * 2];
  for (let i = down; i > 1; i--) if (up % i === 0 && down % i === 0) [up, down] = [up / i, down / i];
  const whole = Math.floor(up / down);
  const rest = up % down;
  return { to: rest === 0 ? String(whole) : `${whole > 0 ? `${whole} ` : ""}${rest}/${down}`, was, is };
}

// 80/20 beef and 50/50 are not amounts.
const isRatio = (number: string) => {
  const [, top, bottom] = /^(\d+)\s*[/⁄]\s*(\d+)$/.exec(number) ?? [];
  return top !== undefined && Number(top) >= Number(bottom);
};

// `opens`: the text begins with an amount if it has a number there, as an
// ingredient does. `foods`: where ingredients are in a step, since "2 onions"
// is an amount and "2 bowls" is not.
function editsIn(text: string, by: Scale, { opens = false, foods = [] }: { opens?: boolean; foods?: readonly number[] }): Edit[] {
  const before = new Set(foods.map((at) => amountBefore(text, at)));
  const edits: Edit[] = [];
  for (const match of text.matchAll(AMOUNTS)) {
    const [at, end] = [match.index, match.index + match[0].length];
    const [ahead, behind] = [text.slice(0, at), text.slice(end)];
    const unit = /^\s*(\p{L}+)/u.exec(behind);
    const word = unit?.[1]!.toLowerCase() ?? "";
    const first = opens && ahead.trim() === "";
    const other = opens && /\bor\s+$/i.test(ahead);
    if (isRatio(match[0]) || !(first || other || UNITS.has(word) || before.has(at))) continue;
    // "½ of the salsa" is a share of it.
    if (word === "of" && !opens) continue;
    if (unit && DISH.test(behind.slice(unit[0].length))) continue;
    if (/\b(?:into|every)\s+$/i.test(ahead) || (!first && (SIZE.test(behind) || /^\s*-?(?:minutes?|mins?|hours?|hrs?|seconds?|degrees?)\b/i.test(behind)))) continue;
    // Each one is that big, however many there are.
    if (/^[^.;()]*?\b(?:each|apiece|per|at a time)\b/i.test(behind.slice(0, 40))) continue;
    if (/\([^)]*$/.test(ahead) && new RegExp(String.raw`^[^)]*\)\s*(?:${PACKED})(?:s|es)?\b`, "i").test(behind)) continue;
    if (/\([^)]*$/.test(ahead) && new RegExp(String.raw`\b(?:${PACKED})(?:s|es)?\b[^(]*\([^)]*$`, "i").test(ahead)) continue;
    // "28 oz can" is the size of a can: two of them, not a bigger one.
    if (new RegExp(String.raw`^\s*\p{L}+\.?\s+(?:${PACKED})(?:s|es)?\b`, "iu").test(behind) && UNITS.has(word) && !new RegExp(String.raw`^(?:${PACKED})s?$`).test(word)) {
      if (!/(?:\d|[¼-¾⅐-⅞]|\b(?:an?|one|two|three|four))\s*\(?$/i.test(ahead)) edits.push({ at, end: at, to: `${scaled("1", by, false).to} × ` });
      continue;
    }
    let last = { was: 1, is: 1 };
    const to = match[0].replace(new RegExp(NUMBER, "g"), (number) => {
      const each = scaled(number, by, METRIC.has(word));
      last = each;
      return each.to;
    });
    edits.push({ at, end, to });
    const now = last.is > 1 ? PLURALS[word] : SINGULARS[word];
    if (unit && now && last.is > 1 !== last.was > 1) {
      const start = end + unit[0].length - word.length;
      edits.push({ at: start, end: start + word.length, to: text[start] === word[0] ? now : now[0]!.toUpperCase() + now.slice(1) });
    }
  }
  // "Half an onion", "zest from 1 lemon" and "1/2-inch ginger" have amounts
  // that cannot be worked out, so say how many times to take it.
  const numbered = /\d|[¼-¾⅐-⅞]/.test(text.replace(/\d+\s*%|(\d+)\s?[/⁄]\s?\d+/g, (all: string, top?: string) => (top === undefined || isRatio(all) ? "" : all)));
  if (opens && (COUNTED.test(text) || (edits.length === 0 && numbered))) return [{ at: 0, end: 0, to: `${scaled("1", by, false).to} × ` }];
  return edits;
}

function changed(line: Line, edits: readonly Edit[]): Line {
  let from = 0;
  return line.map((run) => {
    const [start, stop] = [from, from + run.text.length];
    from = stop;
    let text = "";
    let at = start;
    for (const edit of edits) {
      if (edit.end < start || edit.at >= stop || (edit.end === start && edit.at < start)) continue;
      text += run.text.slice(at - start, Math.max(edit.at, start) - start);
      if (edit.at >= start) text += edit.to;
      at = Math.min(edit.end, stop);
    }
    return { ...run, text: text + run.text.slice(at - start) };
  });
}

const words = (text: string, edits: readonly Edit[]) => changed([{ text }], edits)[0]!.text;

export const scaleItem = (item: string, by: Scale): string => (by === 1 ? item : words(item, editsIn(item, by, { opens: true })));
export const scaleStep = (step: Line, by: Scale, foods: readonly number[]): Line => (by === 1 ? step : changed(step, editsIn(step.map(({ text }) => text).join(""), by, { foods })));

// A yield is all amounts, except for the size of what it makes.
export function scaleYield(yields: string, by: Scale): string {
  if (by === 1) return yields;
  if (COUNTED.test(yields)) return scaleItem(yields, by);
  return yields.replace(AMOUNTS, (found: string, at: number) => (isRatio(found) || SIZE.test(yields.slice(at + found.length)) ? found : found.replace(new RegExp(NUMBER, "g"), (number) => scaled(number, by, false).to)));
}

type Uses = readonly (readonly { step: number; at: number }[])[];
export function scaleRecipe<Of extends Pick<Recipe, "yields" | "groups" | "steps">>(recipe: Of, by: Scale, uses: Uses): Of {
  if (by === 1) return recipe;
  return {
    ...recipe,
    yields: recipe.yields && scaleYield(recipe.yields, by),
    groups: recipe.groups.map((group) => ({ ...group, items: group.items.map((item) => scaleItem(item, by)) })),
    steps: recipe.steps.map((step, i) => scaleStep(step, by, uses.flat().flatMap((use) => (use.step === i ? [use.at] : [])))),
  };
}
