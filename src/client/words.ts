import type { Shelved, Spot, Sync } from "../shared/check.ts";
import type { Line, Part, Recipe, Run, Standing } from "../shared/recipe.ts";
import type { Settings } from "../shared/settings.ts";
import { nameOfTag, sourceOf } from "../shared/tags.ts";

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

const byName = (a: Recipe, b: Recipe) => Number(!a.title) - Number(!b.title) || (a.title ?? "").localeCompare(b.title ?? "", "en", { sensitivity: "base", numeric: true }) || b.at - a.at;

// The index in the order asked for, under its headings. Untitled ones come last
// by name, either way round.
export const NO_SOURCE = "No source yet";
export type Section = { label: string | null; recipes: Shelved[] };
export function sectionsOf(recipes: readonly Shelved[], { sort, reversed, sources }: Pick<Settings, "sort" | "reversed" | "sources">): Section[] {
  const turned = <T,>(list: T[]) => (reversed ? list.reverse() : list);
  if (sort === "name") {
    const sorted = [...recipes].sort(byName);
    const titled = sorted.filter(({ title }) => title);
    return [{ label: null, recipes: [...turned(titled), ...sorted.filter(({ title }) => !title)] }];
  }
  const latest = [...recipes].sort((a, b) => b.at - a.at);
  if (sort === "status") return turned(STANDINGS.map(({ standing, label }): Section => ({ label, recipes: latest.filter((recipe) => recipe.standing === standing) }))).filter((section) => section.recipes.length > 0);
  if (sort === "source") {
    const from = (source: string | null) => recipes.filter(({ tags }) => sourceOf(tags, sources) === source).sort(byName);
    const known = turned(sources.map((source): Section => ({ label: nameOfTag(source), recipes: from(source) })));
    return [...known, { label: NO_SOURCE, recipes: from(null) }].filter((section) => section.recipes.length > 0);
  }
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
