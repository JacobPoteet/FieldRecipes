import type { Fields } from "./draft.ts";

// What Claude would put right in a draft, a line at a time. `small` ones go in
// at once and are shown. The rest wait beside his own words. A `to` of several
// lines splits one step.
export type FieldName = keyof Fields;
export type Change = { field: FieldName; place: number; from: string; to: string[]; small: boolean };
// Something only he knows, such as an amount. `place` is null when it is about
// the whole part.
export type Question = { field: FieldName; place: number | null; question: string };
export type Tidied = { changes: Change[]; questions: Question[] };

export const linesOf = (fields: Fields, field: FieldName): string[] => (typeof fields[field] === "string" ? [fields[field] as string] : (fields[field] as string[]));

// Puts one change in, if the line is still the one it was made for. It may
// have moved since.
export function applied<F extends Fields>(fields: F, { field, place, from, to }: Pick<Change, "field" | "place" | "from" | "to">): F {
  const lines = linesOf(fields, field);
  const at = lines[place] === from ? place : lines.indexOf(from);
  if (at < 0) return fields;
  if (typeof fields[field] === "string") return { ...fields, [field]: to.join(" ") };
  return { ...fields, [field]: [...lines.slice(0, at), ...to, ...lines.slice(at + 1)] };
}
