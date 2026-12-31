import { isMeasure } from "./match.ts";

// The amounts in a recipe, for drawing, for bold and for scaling.

// How an ingredient's amount is written: 2, 1.5, 1/2, 1 3/4, 1-3/4, 1¾ or 2-3.
const FRACTION = String.raw`\d+\s*[/⁄]\s*\d+|[¼½¾⅐-⅞]`;
export const NUMBER = String.raw`(?:\d+(?:[ -]|(?=[¼½¾⅐-⅞])))?(?:${FRACTION})|\d+(?:[.,]\d+)?`;
const AMOUNT = new RegExp(String.raw`^(?:${NUMBER})(?:\s*(?:-|–|to)\s*(?:${NUMBER}))?(?![\d%/-])`);

// How many letters of an ingredient are the amount it opens with.
export const amountIn = (item: string): number => AMOUNT.exec(item)?.[0].length ?? 0;

// Where a remark after a dash begins: "Potatoes - add before any liquids".
export function remarkIn(item: string): number {
  const at = item.search(/\s[-–—]+\s*(?=\p{L})/u);
  return at > 0 ? at : item.length;
}

// Text cut round its fractions, so that they can be drawn as such. A whole
// number before one belongs to it, or 1 3/4 reads as 13/4.
export type Figure = { text: string } | { whole: string; gap: string; top: string; bottom: string };
const CHARACTERS: Record<string, [string, string]> = { "¼": ["1", "4"], "½": ["1", "2"], "¾": ["3", "4"], "⅓": ["1", "3"], "⅔": ["2", "3"], "⅕": ["1", "5"], "⅙": ["1", "6"], "⅛": ["1", "8"], "⅜": ["3", "8"], "⅝": ["5", "8"], "⅞": ["7", "8"] };
export function figuresIn(text: string): Figure[] {
  const found: Figure[] = [];
  let from = 0;
  for (const match of text.matchAll(/(?<![\d/⁄.])(?:(\d+)([ -]?))?(?:(?<=^|[ -]|[^\d])(\d{1,2})[/⁄](\d{1,3})(?![\d/⁄])|([¼½¾⅓⅔⅕⅙⅛⅜⅝⅞]))/g)) {
    const [all, whole = "", gap = "", top, bottom, one] = match;
    const [up, down] = one ? CHARACTERS[one]! : [top!, bottom!];
    if (match.index > from) found.push({ text: text.slice(from, match.index) });
    found.push({ whole, gap, top: up, bottom: down });
    from = match.index + all.length;
  }
  if (from < text.length) found.push({ text: text.slice(from) });
  return found;
}

// Where the amount before a food begins, in a step: "Add 2 cups warm broth"
// has one before "broth". Null when there is none, or when the number is a
// time, a heat or a size.
const BEFORE = new RegExp(String.raw`(?<![\d/⁄.\p{L}])((?:${NUMBER})(?:\s*(?:-|–|to)\s*(?:${NUMBER}))?)\s*((?:\(?[\p{L}]+\.?\)?\s+){0,4})$`, "u");
export function amountBefore(text: string, at: number): number | null {
  const found = BEFORE.exec(text.slice(0, at));
  if (!found) return null;
  const between = found[2]!.toLowerCase().match(/\p{L}+/gu) ?? [];
  return between.every((word) => isMeasure(word)) ? found.index : null;
}

// The numbers in some words as values, sorted, so that ½, 1/2 and 0.5 are the
// same and a changed amount is not.
export function valuesIn(text: string): number[] {
  const values: number[] = [];
  const rest = figuresIn(text).map((each) => {
    if ("text" in each) return each.text;
    values.push(Number(each.whole || 0) + Number(each.top) / Number(each.bottom));
    return " ";
  });
  for (const [found] of rest.join("").replace(/(\d),(?=\d{3})/g, "$1").matchAll(/\d+(?:\.\d+)?/g)) values.push(Number(found));
  return values.map((value) => Math.round(value * 1000) / 1000).sort((a, b) => a - b);
}
