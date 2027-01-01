import type { Check, Journal, Problem, Shelf, Snapshot, Tagged } from "../shared/check.ts";
import type { RecipeDiff } from "../shared/diff.ts";
import type { Answered, Draft, Fields } from "../shared/draft.ts";
import type { Settings, SettingsChange } from "../shared/settings.ts";
import type { Tidied } from "../shared/tidy.ts";
import { reportFault } from "./faults.ts";

// What the server said went wrong.
export class ApiError extends Error {
  readonly problem: Problem;

  constructor(problem: Problem) {
    super(problem.error);
    this.problem = problem;
  }
}

async function ask<T>(path: string, body?: object): Promise<T> {
  const [type, sent] = body instanceof Blob ? [body.type, body] : ["application/json", JSON.stringify(body)];
  let answer: Response;
  try {
    answer = await fetch(path, body ? { method: "POST", headers: { "content-type": type }, body: sent } : {});
  } catch {
    throw new ApiError({ error: "Field Recipes stopped answering. Close it and open it again." });
  }
  const said: unknown = await answer.json().catch(() => null);
  if (!answer.ok || said === null) throw new ApiError((said as Problem | null) ?? { error: "Field Recipes gave no answer. Try again." });
  return said as T;
}

export const api = {
  shelf: () => ask<Shelf>("/api/shelf"),
  sync: () => ask<Shelf>("/api/sync", {}),
  set: (change: SettingsChange) => ask<Settings>("/api/settings", change),
  journals: () => ask<Journal[]>("/api/journals"),
  snapshots: () => ask<Snapshot[]>("/api/snapshots"),
  snap: (name: string) => ask<Snapshot[]>("/api/snapshots", { name }),
  compare: (from: string, to: string) => ask<RecipeDiff[]>("/api/snapshots/compare", { from, to }),
  check: (id: string) => ask<Check>("/api/check", { id }),
  // Every finding of the recipe that is fine as it is.
  fine: (id: string, keys: string[]) => ask<string[]>("/api/fine", { id, keys }),
  tag: (id: string, tags: string[]) => ask<Tagged>("/api/tags", { id, tags }),
  putDraft: (draft: Draft) => ask<Draft>("/api/drafts", draft),
  send: (id: string) => ask<Shelf>("/api/drafts/send", { id }),
  sort: ({ title, yields, ingredients, steps, notes }: Fields, rough: string) => ask<Fields>("/api/drafts/sort", { filed: { title, yields, ingredients, steps, notes }, rough }),
  ask: ({ title, yields, ingredients, steps, notes }: Fields, talk: Answered[]) => ask<string[]>("/api/drafts/ask", { filed: { title, yields, ingredients, steps, notes }, talk }),
  answer: ({ title, yields, ingredients, steps, notes }: Fields, talk: Answered[]) => ask<Fields>("/api/drafts/answer", { filed: { title, yields, ingredients, steps, notes }, talk }),
  tidy: ({ title, yields, ingredients, steps, notes }: Fields) => ask<Tidied>("/api/drafts/tidy", { title, yields, ingredients, steps, notes }),
  addPhoto: (id: string, photo: Blob) => ask<{ photo: string }>(`/api/drafts/${id}/photo`, photo),
  signIn: () => ask<object>("/api/claude/sign-in", {}),
};

// Anything the server did not say is a slip on this page.
export function problemOf(error: unknown): Problem {
  if (error instanceof ApiError) return error.problem;
  reportFault("action", error);
  return { error: "Something went wrong. Try again." };
}
