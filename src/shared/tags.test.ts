import { expect, test } from "vitest";
import { tagFrom, tagsIn } from "./tags.ts";

test.each([
  ["weeknight", "#weeknight"],
  ["#Soup", "#Soup"],
  ["moms recipe", "#MomsRecipe"],
  ["MOMSRECIPE", "#MomsRecipe"],
  ["americas test kitchen", "AmericasTestKitchen"],
  ["slow cooker", "#SlowCooker"],
  [" # ", null],
])("%j is %j", (typed, tag) => expect(tagFrom(typed, ["#MomsRecipe", "AmericasTestKitchen"])).toBe(tag));

test("tags come with how many recipes have them", () => {
  expect(tagsIn([{ tags: ["#A", "#B"] }, { tags: ["#B", "#B"] }, { tags: [] }])).toEqual([{ tag: "#B", count: 2 }, { tag: "#A", count: 1 }]);
});
