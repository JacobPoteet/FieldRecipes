import type { Check, Problem, Shelf } from "../shared/check.ts";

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
  choose: (id: string) => ask<Shelf>("/api/journal", { id }),
  check: (id: string) => ask<Check>("/api/check", { id }),
  // With no key, every finding shows again.
  fine: (id: string, key: string | null) => ask<string[]>("/api/fine", { id, key }),
  signIn: () => ask<object>("/api/claude/sign-in", {}),
};

export const problemOf = (error: unknown): Problem => (error instanceof ApiError ? error.problem : { error: "Something went wrong. Try again." });
