import { expect, test } from "vitest";
import { History, type Steps } from "./undo.ts";

test("goes back and forth, and a new step ends the way forth", async () => {
  let [value, steps] = [0, { undo: null, redo: null } as Steps];
  const history = new History((now) => void (steps = now));
  const to = (label: string, next: number) => {
    let before = 0;
    return history.do({ label, redo: async () => void ([before, value] = [value, next]), undo: async () => void (value = before) });
  };
  await Promise.all([to("one", 1), to("two", 2)]);
  expect([value, steps]).toEqual([2, { undo: "two", redo: null }]);
  await Promise.all([history.undo(), history.undo(), history.undo()]);
  expect([value, steps]).toEqual([0, { undo: null, redo: "one" }]);
  await history.redo();
  expect([value, steps]).toEqual([1, { undo: "one", redo: "two" }]);
  await to("three", 3);
  expect(steps).toEqual({ undo: "three", redo: null });
});

test("one that fails can be tried again, and is not remembered as done", async () => {
  let [broken, steps] = [true, { undo: null, redo: null } as Steps];
  const history = new History((now) => void (steps = now));
  const shaky = async () => {
    if (broken) throw new Error("no");
  };
  await expect(history.do({ label: "never", redo: shaky, undo: shaky })).rejects.toThrow("no");
  await history.do({ label: "mark", redo: async () => undefined, undo: shaky });
  await expect(history.undo()).rejects.toThrow("no");
  broken = false;
  await history.undo();
  expect(steps).toEqual({ undo: null, redo: "mark" });
});
