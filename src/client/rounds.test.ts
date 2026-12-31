import { expect, test } from "vitest";
import type { Check, Problem } from "../shared/check.ts";
import { goRound, type Round } from "./rounds.ts";

const ids = ["a", "b", "c", "d", "e", "f", "g", "h"];
const soon = () => new Promise((resolve) => setTimeout(resolve, 1));

function going(answer: (id: string) => Problem | null, stopAfter = Infinity) {
  const seen = { asked: [] as string[], checked: [] as string[], most: 0, last: null as Round | null };
  let now = 0;
  const run = goRound(ids, {
    ask: async (id) => {
      seen.asked.push(id);
      seen.most = Math.max(seen.most, ++now);
      await soon();
      now--;
      const problem = answer(id);
      if (problem) throw problem;
      return {} as Check;
    },
    problemOf: (error) => error as Problem,
    onCheck: (id) => seen.checked.push(id),
    onRound: (round) => (seen.last = round),
    stopped: () => seen.checked.length >= stopAfter,
  });
  return { seen, run };
}

test("gets through them all, three at once", async () => {
  const { seen, run } = going(() => null);
  expect(await run).toBeNull();
  expect(seen).toMatchObject({ asked: ids, checked: ids, most: 3, last: { total: 8, done: 8, failed: 0 } });
});

test("passes over one that fails", async () => {
  const { seen, run } = going((id) => (id === "b" ? { error: "no" } : null));
  expect(await run).toBeNull();
  expect(seen.last).toEqual({ total: 8, done: 7, failed: 1 });
});

test("halts when every other would fail too", async () => {
  const { seen, run } = going((id) => (id === "d" ? { error: "signed out", fix: "claude", halts: true } : null));
  expect(await run).toEqual({ error: "signed out", fix: "claude", halts: true });
  expect(seen.asked.length).toBeLessThan(ids.length);
});

test("stops when told to, and keeps what it has", async () => {
  const { seen, run } = going(() => null, 2);
  expect(await run).toBeNull();
  expect(seen.asked.length).toBeLessThan(ids.length);
  expect(seen.checked).toHaveLength(seen.asked.length);
});
