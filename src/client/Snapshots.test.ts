import { expect, test } from "vitest";
import { latest } from "./Snapshots.tsx";

const snap = (id: string, changed: number | null) => ({ id, at: 0, name: "", changed, count: 1 }) as never;

test("the last change is what is shown first, and one snapshot alone is not held against itself", () => {
  expect(latest([])).toBeNull();
  expect(latest([snap("a", null)])).toBeNull();
  expect(latest([snap("b", 0), snap("a", null)])).toEqual({ from: "a", to: "b" });
  expect(latest([snap("c", 0), snap("b", 2), snap("a", null)])).toEqual({ from: "a", to: "c" });
});
