import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { loadPlace, placeOn, savePlace } from "./place.ts";

const screens = [{ x: 0, y: 0, width: 1920, height: 1040 }, { x: 1920, y: 0, width: 1280, height: 720 }];
const at = (x: number, y: number) => ({ x, y, width: 1000, height: 700, maximized: false });

test("opens where it was, on any monitor", () => {
  expect(placeOn(at(100, 50), screens)).toEqual({ x: 100, y: 50, width: 1000, height: 700 });
  expect(placeOn(at(2000, 0), screens)).toMatchObject({ x: 2000 });
});

test("keeps its size but not its place when that monitor is gone, or its title bar is out of reach", () => {
  for (const place of [at(2000, 0), at(-950, 0), at(100, -20), at(100, 1030)]) expect(placeOn(place, screens.slice(0, 1))).toEqual({ width: 1000, height: 700 });
});

test("a first start and a broken file open at the usual size", () => {
  const folder = mkdtempSync(join(tmpdir(), "field-recipes-"));
  const file = join(folder, "new", "window.json");
  expect(placeOn(loadPlace(file), screens)).toEqual({ width: 1360, height: 900 });
  savePlace(file, at(5, 6));
  expect(loadPlace(file)).toEqual(at(5, 6));
  writeFileSync(file, '{"x":1}');
  expect(loadPlace(file)).toBeNull();
  rmSync(folder, { recursive: true, force: true });
});
