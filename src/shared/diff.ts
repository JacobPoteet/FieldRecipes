import { textOf, type Recipe } from "./recipe.ts";

// What changed between two copies of a recipe, line by line and then word by
// word within a line that was only edited.

export type DiffPiece = { text: string; kind: "same" | "gone" | "added" };
// Every line of both, in order. Null stands for a stretch that did not change.
export type PartDiff = { part: string; lines: (DiffPiece[] | null)[] };
// `parts` is empty for a change that is only in bold or italics.
export type RecipeDiff = { id: string; title: string | null; change: "added" | "gone" | "changed"; parts: PartDiff[] };

const words = (text: string) => text.match(/\n|[^\S\n]+|\S+/g) ?? [];
// Past this many pairs to compare, the middle is taken as rewritten.
const MOST = 4_000_000;

export function diffWords(before: string, after: string): DiffPiece[] {
  const [a, b] = [words(before), words(after)];
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const [from, to] = [a.slice(start, a.length - end), b.slice(start, b.length - end)];

  const pieces: DiffPiece[] = [];
  const add = (kind: DiffPiece["kind"], text: string) => {
    if (!text) return;
    const last = pieces.at(-1);
    if (last?.kind === kind) last.text += text;
    else pieces.push({ kind, text });
  };
  add("same", a.slice(0, start).join(""));
  let [gone, added] = ["", ""];
  const flush = () => {
    add("gone", gone);
    add("added", added);
    [gone, added] = ["", ""];
  };
  const shared = from.length * to.length > MOST ? [] : longest(from, to);
  let [i, j] = [0, 0];
  for (const [x, y] of [...shared, [from.length, to.length] as const]) {
    gone += from.slice(i, x).join("");
    added += to.slice(j, y).join("");
    [i, j] = [x + 1, y + 1];
    if (x === from.length) break;
    const word = from[x]!;
    // A space alone between two changes belongs to both, or every changed
    // word would stand by itself.
    if (/^[^\S\n]+$/.test(word) && (gone || added) && !(shared.some(([p, q]) => p === x + 1 && q === y + 1))) {
      gone += word;
      added += word;
    } else {
      flush();
      add("same", word);
    }
  }
  flush();
  add("same", a.slice(a.length - end).join(""));
  return pieces;
}

// Two lines are one line edited when they share at least this much of the
// longer one's letters. Anything less is one line gone and another in its place.
const ALIKE = 0.5;

export function diffLines(before: string, after: string): (DiffPiece[] | null)[] {
  const [a, b] = [before, after].map((text) => text.split("\n").filter(Boolean)) as [string[], string[]];
  const shown: (DiffPiece[] | null)[] = [];
  let [i, j] = [0, 0];
  for (const [x, y] of [...longest(a, b), [a.length, b.length] as const]) {
    const added = b.slice(j, y);
    let next = 0;
    for (const line of a.slice(i, x)) {
      const match = added.findIndex((other, k) => k >= next && alike(line, other));
      if (match < 0) {
        shown.push([{ kind: "gone", text: line }]);
        continue;
      }
      for (const text of added.slice(next, match)) shown.push([{ kind: "added", text }]);
      shown.push(diffWords(line, added[match]!));
      next = match + 1;
    }
    for (const text of added.slice(next)) shown.push([{ kind: "added", text }]);
    [i, j] = [x + 1, y + 1];
    if (x < a.length && shown.at(-1) !== null) shown.push(null);
  }
  return shown;
}

function alike(a: string, b: string): boolean {
  const same = diffWords(a, b).reduce((sum, { kind, text }) => sum + (kind === "same" ? text.trim().length : 0), 0);
  return same >= ALIKE * Math.max(a.length, b.length);
}

// The longest run of words or lines both share, in order, as pairs of places.
function longest(a: readonly string[], b: readonly string[]): [number, number][] {
  const width = b.length + 1;
  const best = new Uint32Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) best[i * width + j] = a[i] === b[j] ? best[(i + 1) * width + j + 1]! + 1 : Math.max(best[(i + 1) * width + j]!, best[i * width + j + 1]!);
  const pairs: [number, number][] = [];
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (a[i] === b[j]) pairs.push([i++, j++]);
    else if (best[(i + 1) * width + j]! >= best[i * width + j + 1]!) i++;
    else j++;
  }
  return pairs;
}

const PARTS: readonly [string, (recipe: Recipe) => string][] = [
  ["Title", (recipe) => recipe.title ?? ""],
  ["Yields", (recipe) => recipe.yields ?? ""],
  ["Ingredients", (recipe) => recipe.groups.flatMap(({ name, items }) => [...(name ? [`${name}:`] : []), ...items]).join("\n")],
  ["Directions", (recipe) => recipe.steps.map(textOf).join("\n")],
  ["Notes", (recipe) => [...recipe.intro, ...recipe.notes].map(textOf).join("\n")],
  ["Tags", (recipe) => recipe.tags.join(" ")],
  ["Photos", (recipe) => (recipe.photos > 0 ? String(recipe.photos) : "")],
  ["Date", (recipe) => new Date(recipe.at).toISOString().slice(0, 16).replace("T", " ")],
];

// These are a line each, and always one line edited.
const SHORT = ["Title", "Yields", "Tags", "Photos", "Date"];

// What someone reading the recipe would see, bold and italics included.
const seen = ({ title, yields, intro, groups, steps, notes, tags, photos, at }: Recipe) => JSON.stringify([title, yields, intro, groups.map(({ name, items }) => [name, items]), steps, notes, tags, photos, at]);

// Null when they read the same.
export function diffRecipes(before: Recipe | undefined, after: Recipe | undefined): RecipeDiff | null {
  const either = after ?? before;
  if (!either || (before && after && seen(before) === seen(after))) return null;
  const parts = PARTS.flatMap(([part, text]): PartDiff[] => {
    const [from, to] = [before ? text(before) : "", after ? text(after) : ""];
    return from === to ? [] : [{ part, lines: SHORT.includes(part) ? [diffWords(from, to)] : diffLines(from, to) }];
  });
  return { id: either.id, title: either.title, change: !before ? "added" : !after ? "gone" : "changed", parts };
}
