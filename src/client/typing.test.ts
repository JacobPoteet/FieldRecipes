import { expect, test } from "vitest";
import { newDraft, type Draft } from "../shared/draft.ts";
import { Typing } from "./typing.ts";

const titled = (title: string, change: Partial<Draft> = {}): Draft => ({ ...newDraft("A".repeat(32), 0, []), title, ...change });
const until = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test("saves what was typed last, once the typing stops", async () => {
  const saved: string[] = [];
  const typing = new Typing({ save: async ({ title }) => void saved.push(title), onSaved: () => undefined, wait: 20 });
  for (const title of ["T", "To", "Toast"]) typing.put(titled(title));
  expect(typing.over([{ ...titled("Old"), fine: ["x"] }])).toMatchObject([{ title: "Toast", fine: ["x"] }]);
  await until(60);
  expect([saved, typing.unsaved()]).toEqual([["Toast"], []]);
});

test("something typed while a save runs is saved after it", async () => {
  const saved: string[] = [];
  const typing = new Typing({
    save: async ({ title }) => {
      await until(15);
      saved.push(title);
    },
    onSaved: () => undefined,
    wait: 1,
  });
  typing.put(titled("One"));
  const first = typing.flush("A".repeat(32));
  await until(5);
  typing.put(titled("Two"));
  await first;
  expect(typing.unsaved()).toMatchObject([{ title: "Two" }]);
  await typing.flush("A".repeat(32));
  expect(saved).toEqual(["One", "Two"]);
});

test("a failed save loses nothing, and says so", async () => {
  const errors: unknown[] = [];
  let broken = true;
  const typing = new Typing({ save: () => (broken ? Promise.reject(new Error("full")) : Promise.resolve()), onSaved: (error) => errors.push(error), wait: 1000 });
  typing.put(titled("Kept"));
  await expect(typing.flush("A".repeat(32))).rejects.toThrow("full");
  expect(typing.over([])).toMatchObject([{ title: "Kept" }]);
  broken = false;
  await typing.flush("A".repeat(32));
  expect([errors.length, errors[1], typing.unsaved()]).toEqual([2, null, []]);
});

test("one thrown away is off the shelf before the server hears of it", () => {
  const typing = new Typing({ save: async () => undefined, onSaved: () => undefined, wait: 1000 });
  typing.put(titled("Gone", { discarded: 1 }));
  expect(typing.over([{ ...titled("Gone"), fine: [] }])).toEqual([]);
});
