import type { Check, Problem, Shelved } from "../shared/check.ts";

// Checking many recipes, a few at a time. One that fails is counted and passed
// over, unless the rest would fail the same way.

export type Round = { total: number; done: number; failed: number };
type Options = {
  ask: (id: string) => Promise<Check>;
  problemOf: (error: unknown) => Problem;
  onCheck: (id: string, check: Check) => void;
  onRound: (round: Round) => void;
  stopped: () => boolean;
};

const AT_ONCE = 3;

// Ends with why it halted, or null when it got through them all or was stopped.
export async function goRound(ids: readonly string[], { ask, problemOf, onCheck, onRound, stopped }: Options): Promise<Problem | null> {
  const round: Round = { total: ids.length, done: 0, failed: 0 };
  let next = 0;
  let halt: Problem | null = null;
  onRound({ ...round });
  const work = async () => {
    while (next < ids.length && !halt && !stopped()) {
      const id = ids[next++]!;
      try {
        onCheck(id, await ask(id));
        round.done++;
      } catch (error) {
        const problem = problemOf(error);
        if (problem.halts) halt ??= problem;
        else round.failed++;
      }
      onRound({ ...round });
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  return halt;
}

// The ones with both halves that Claude has not read as they are now.
export const uncheckedIn = (recipes: readonly Shelved[]): string[] => recipes.filter(({ check }) => check?.by === "name").map(({ id }) => id);
