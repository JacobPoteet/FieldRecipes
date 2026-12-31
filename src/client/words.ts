import type { Shelved, Spot, Sync } from "../shared/check.ts";
import type { DiffPiece } from "../shared/diff.ts";
import type { Line, Part, Recipe, Run, Standing } from "../shared/recipe.ts";
import type { Sort } from "../shared/settings.ts";

// The words and small sums the pages share.

export const nameOf = (recipe: Pick<Recipe, "title">): string => recipe.title ?? "No title yet";

export const STANDINGS: readonly { standing: Standing; label: string }[] = [
  { standing: "empty", label: "Nothing written yet" },
  { standing: "partial", label: "Half written" },
  { standing: "photo", label: "Needs a photo" },
  { standing: "complete", label: "Complete" },
];

const PARTS: Record<Part, string> = { title: "a title", ingredients: "ingredients", directions: "directions", photo: "a photo" };
export const listOf = (words: readonly string[]): string => new Intl.ListFormat("en").format(words);
export const missingOf = (recipe: Pick<Recipe, "missing">): string => listOf(recipe.missing.map((part) => PARTS[part]));

export const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

// The day on the clock where the entry was written.
export function dayOf({ at, zone }: Pick<Recipe, "at" | "zone">, style: "short" | "long"): string {
  const options: Intl.DateTimeFormatOptions = style === "short" ? { month: "numeric", day: "numeric", year: "2-digit" } : { month: "long", day: "numeric", year: "numeric" };
  try {
    return new Date(at).toLocaleDateString("en-US", { ...options, ...(zone && { timeZone: zone }) });
  } catch {
    return new Date(at).toLocaleDateString("en-US", options);
  }
}

const plain = (text: string) => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

// By title, tag or ingredient, every word somewhere.
export function finds(recipe: Recipe, wanted: string): boolean {
  const text = plain([recipe.title ?? "", ...recipe.tags, ...recipe.groups.flatMap((group) => group.items)].join("\n"));
  return plain(wanted).split(/\s+/).every((word) => text.includes(word));
}

// `fix` is what a slip should say, written after it.
export type Mark = Pick<Spot, "at" | "end"> & ({ kind: "lit" | "unlisted" } | { kind: "slip"; fix: string });
export type Piece = Run & { lit: boolean; unlisted: boolean; slip: boolean; fix: string | null };

// A line cut wherever its own style or a mark over it begins or ends.
export function piecesOf(line: Line, marks: readonly Mark[]): Piece[] {
  let start = 0;
  return line.flatMap((run) => {
    const [from, to] = [start, start + run.text.length];
    start = to;
    const cuts = [...new Set([from, to, ...marks.flatMap(({ at, end }) => [at, end]).filter((cut) => cut > from && cut < to)])].sort((a, b) => a - b);
    return cuts.slice(0, -1).map((cut, i): Piece => {
      const end = cuts[i + 1]!;
      const over = (kind: Mark["kind"]) => marks.some((mark) => mark.kind === kind && mark.at <= cut && mark.end >= end);
      const ends = marks.find((mark) => mark.kind === "slip" && mark.at < end && mark.end === end);
      return { ...run, text: run.text.slice(cut - from, end - from), lit: over("lit"), unlisted: over("unlisted"), slip: over("slip"), fix: ends?.kind === "slip" ? ends.fix : null };
    });
  });
}

// How an ingredient's amount is written: 2, 1.5, 1/2, 1 3/4, 1-3/4, 1¾ or 2-3.
const FRACTION = String.raw`\d+\s*[/⁄]\s*\d+|[¼½¾⅐-⅞]`;
const NUMBER = String.raw`(?:\d+(?:[ -]|(?=[¼½¾⅐-⅞])))?(?:${FRACTION})|\d+(?:[.,]\d+)?`;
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

const byName = (a: Recipe, b: Recipe) => Number(!a.title) - Number(!b.title) || (a.title ?? "").localeCompare(b.title ?? "", "en", { sensitivity: "base", numeric: true }) || b.at - a.at;

// The index in the order asked for, under its headings. Untitled ones come last
// by name, either way round.
export type Section = { label: string | null; recipes: Shelved[] };
export function sectionsOf(recipes: readonly Shelved[], sort: Sort, reversed: boolean): Section[] {
  const turned = <T,>(list: T[]) => (reversed ? list.reverse() : list);
  if (sort === "name") {
    const sorted = [...recipes].sort(byName);
    const titled = sorted.filter(({ title }) => title);
    return [{ label: null, recipes: [...turned(titled), ...sorted.filter(({ title }) => !title)] }];
  }
  const latest = [...recipes].sort((a, b) => b.at - a.at);
  if (sort === "status") return turned(STANDINGS.map(({ standing, label }): Section => ({ label, recipes: latest.filter((recipe) => recipe.standing === standing) }))).filter((section) => section.recipes.length > 0);
  const years = new Map<string, Shelved[]>();
  for (const recipe of turned(latest)) {
    const year = /\d{4}$/.exec(dayOf(recipe, "long"))![0];
    years.set(year, [...(years.get(year) ?? []), recipe]);
  }
  return [...years].map(([label, recipes]) => ({ label, recipes }));
}

// Whether this PC and Day One hold the same recipes, as far as can be known:
//   same     they matched at the last sync, not long ago
//   old      they matched then, and nobody has looked since
//   ahead    changed here, and not sent yet
//   refused  Day One would not take a change made here
//   unknown  never synced from here, or Day One's tool would not say
export type Match = "same" | "old" | "ahead" | "refused" | "unknown";
const OLD_MS = 60 * 60_000;
export function matchOf({ at, waiting, refused, known }: Sync, now: number): Match {
  if (refused.length > 0) return "refused";
  if (waiting.length > 0) return "ahead";
  if (at === null || !known) return "unknown";
  return now - at < OLD_MS ? "same" : "old";
}

// The time today, or the day.
export function whenOf(at: number, now: number): string {
  const then = new Date(at);
  return then.toDateString() === new Date(now).toDateString() ? then.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : then.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

// A part's changes line by line: the lines that changed, and null for each
// stretch that did not.
export function changedLines(pieces: readonly DiffPiece[]): (DiffPiece[] | null)[] {
  const lines: DiffPiece[][] = [[]];
  for (const { kind, text } of pieces) {
    text.split("\n").forEach((part, i) => {
      if (i > 0) lines.push([]);
      if (part) lines.at(-1)!.push({ kind, text: part });
    });
  }
  const shown: (DiffPiece[] | null)[] = [];
  for (const line of lines.filter((line) => line.length > 0)) {
    if (line.some(({ kind }) => kind !== "same")) shown.push(line);
    else if (shown.at(-1) !== null) shown.push(null);
  }
  return shown;
}
