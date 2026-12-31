import type { Spot } from "../shared/check.ts";
import type { Line, Part, Recipe, Run, Standing } from "../shared/recipe.ts";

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
