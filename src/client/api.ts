import type { Check, Journal, Problem, Shelf, Snapshot } from "../shared/check.ts";
import type { RecipeDiff } from "../shared/diff.ts";
import type { Settings, SettingsChange } from "../shared/settings.ts";

// What the server said went wrong.
export class ApiError extends Error {
  readonly problem: Problem;

  constructor(problem: Problem) {
    super(problem.error);
    this.problem = problem;
  }
}

async function ask<T>(path: string, body?: object): Promise<T> {
  let answer: Response;
  try {
    answer = await fetch(path, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {});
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
  signIn: () => ask<object>("/api/claude/sign-in", {}),
};

export const problemOf = (error: unknown): Problem => (error instanceof ApiError ? error.problem : { error: "Something went wrong. Try again." });
