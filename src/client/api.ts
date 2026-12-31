import type { Check, Problem, Shelf } from "../shared/check.ts";

// An error the server put into words, with what would fix it.
export class ApiError extends Error {
  readonly fix: Problem["fix"];

  constructor({ error, fix }: Problem) {
    super(error);
    this.fix = fix;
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
  signIn: () => ask<object>("/api/claude/sign-in", {}),
};

export const problemOf = (error: unknown): Problem => (error instanceof ApiError ? { error: error.message, ...(error.fix && { fix: error.fix }) } : { error: "Something went wrong. Try again." });
