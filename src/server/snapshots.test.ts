import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { RawEntry } from "./parse.ts";
import { Snapshots } from "./snapshots.ts";

let home: string;
beforeEach(() => void (home = mkdtempSync(join(tmpdir(), "field-recipes-"))));
afterEach(() => rmSync(home, { recursive: true, force: true }));

const entry = (id: string, body: string): RawEntry => ({ id, at: 1, zone: null, tags: ["#Recipe"], photos: 1, body, richTextJSON: { contents: [{ text: body }] } });
const files = () => readdirSync(join(home, "snapshots", "entries")).length;

test("an entry comes back whole, and is stored once", async () => {
  const kept = new Snapshots(home);
  const first = await kept.take([entry("a", "1"), entry("b", "1")], { by: "app" });
  const second = await kept.take([entry("a", "2"), entry("b", "1")], { by: "app" });
  expect(files()).toBe(3);
  expect(await new Snapshots(home).entries(first!)).toEqual([entry("a", "1"), entry("b", "1")]);
  expect(await kept.entries(second!)).toEqual([entry("a", "2"), entry("b", "1")]);
  expect((await new Snapshots(home).list()).map(({ id, changed }) => [id, changed])).toEqual([[second, 1], [first, null]]);
});

test("nothing new makes no snapshot, even at once or after a restart", async () => {
  const kept = new Snapshots(home);
  const taken = await Promise.all([1, 2, 3].map(() => kept.take([entry("a", "1")], { by: "app" })));
  expect(taken.filter(Boolean)).toHaveLength(1);
  expect(await new Snapshots(home).take([entry("a", "1")], { by: "app" })).toBeNull();
});

test("they stay in order when the clock goes back", async () => {
  let now = 5000;
  const kept = new Snapshots(home, () => now);
  await kept.take([entry("a", "1")], { by: "app" });
  now = 1000;
  await kept.take([entry("a", "2")], { by: "app" });
  expect((await kept.list()).map(({ at }) => at)).toEqual([1000, 5000]);
});

test("a broken file costs only itself, and is left alone", async () => {
  const id = await new Snapshots(home).take([entry("a", "1")], { by: "hand", name: "Good" });
  writeFileSync(join(home, "snapshots", "000000000009999-abcd.json"), "{ half");
  expect((await new Snapshots(home).list()).map(({ name }) => name)).toEqual(["Good"]);
  writeFileSync(join(home, "snapshots", "entries", readdirSync(join(home, "snapshots", "entries"))[0]!), "{ half");
  await expect(new Snapshots(home).entries(id!)).rejects.toThrow(/cannot be read/);
  expect(readdirSync(join(home, "snapshots"))).toContain("000000000009999-abcd.json");
});
