import { valuesIn } from "./amounts.ts";
import { diffWords } from "./diff.ts";

// Tells a small correction from a rewording. A small one goes in and is shown;
// anything more waits until he takes it.

// Letters to put in, take out or change to get from one to the other.
export function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next.push(Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)));
    row = next;
  }
  return row[b.length]!;
}

export const isNear = (from: string, to: string): boolean => distance(from, to) <= Math.max(2, Math.floor(from.length / 3));

// Stricter, since these go in unasked: "teh" is "the", and "salt" is not "malt".
const letters = (word: string) => [...word].sort().join("");
const isTypo = (from: string, to: string) => letters(from) === letters(to) || (from[0] === to[0] && (from.length < 5 ? distance(from, to) <= 1 : isNear(from, to)));

const UNITS: Record<string, string> = { tbsp: "tablespoon", tbs: "tablespoon", tbl: "tablespoon", t: "teaspoon", tsp: "teaspoon", c: "cup", oz: "ounce", lb: "pound", g: "gram", min: "minute", hr: "hour", sec: "second", pkg: "package", qt: "quart", pt: "pint" };
// Words that hold others together and say nothing of their own.
export const LITTLE = new Set("a an the of to in on it is are and or with into for at then until them".split(" "));

// "T" is a tablespoon and "t" a teaspoon, so that one is read before its case
// is lost.
function bareWord(word: string): string {
  const bare = word.replace(/[^\p{L}\p{N}/⁄¼½¾⅐-⅞]/gu, "");
  if (bare === "T") return "tablespoon";
  const low = bare.toLowerCase();
  const one = low.length > 2 ? low.replace(/s$/, "") : low;
  return UNITS[low] ?? UNITS[one] ?? one;
}

// The numbers are compared as numbers, so what is left here is words.
const wordsIn = (text: string) => text.split(/\s+/).map(bareWord).filter((word) => word && !/^[\d/⁄¼½¾⅐-⅞]+$/.test(word));

export const sameNumbers = (from: string, to: string): boolean => valuesIn(from).join() === valuesIn(to).join();

export function isSmall(from: string, to: string): boolean {
  if (!sameNumbers(from, to)) return false;
  let cost = 0;
  let gone: string[] = [];
  let added: string[] = [];
  const settle = (): boolean => {
    const [a, b] = [gone, added];
    [gone, added] = [[], []];
    if (a.join(" ") === b.join(" ")) return true;
    cost += Math.max(a.length, b.length);
    if (a.length === b.length && a.every((word, i) => isTypo(word, b[i]!))) return true;
    const [x, y] = [a, b].map((words) => words.filter((word) => !LITTLE.has(word))) as [string[], string[]];
    // One word run together or split in two is still the same letters.
    return x.join("") === y.join("") || (x.length === y.length && x.every((word, i) => isTypo(word, y[i]!)));
  };
  for (const { kind, text } of diffWords(from, to)) {
    if (kind === "gone") gone.push(...wordsIn(text));
    else if (kind === "added") added.push(...wordsIn(text));
    else if (wordsIn(text).length > 0 && !settle()) return false;
  }
  return settle() && cost <= Math.max(2, Math.ceil(wordsIn(from).length * 0.34));
}
