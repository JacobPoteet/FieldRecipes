import { existsSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { evergreenOf, EVERGREENS, engravingsOf, INGREDIENTS } from "./engravings.ts";

const of = (title: string, ...items: string[]) => engravingsOf({ title, groups: [{ name: null, items }] as never });

describe("the engravings beside a name", () => {
  test("what it is called after comes first, and what is in everything last", () => {
    expect(of("Weeknight Tomato Soup", "2 tablespoons olive oil", "1 yellow onion", "3 cloves garlic", "1 can crushed tomatoes")).toEqual(["tomato", "olive"]);
    expect(of("Hash", "1 onion", "1 bell pepper", "2 carrots")).toEqual(["pepper", "carrot"]);
  });

  test("only what it uses", () => {
    expect(of("Plain", "Salt and pepper", "1 tablespoon cornstarch", "1 tsp rice vinegar")).toEqual([]);
    expect(of("Peppermint Peacoat")).toEqual([]);
  });

  test("meat and fish, but not their broth", () => {
    expect(of("Lemon Herb Chicken")).toEqual(["chicken", "lemon"]);
    expect(of("Fish Tacos", "2 limes", "1/2 cup sour cream")).toEqual(["fish", "lemon"]);
    expect(of("Stew", "2 lb chuck roast", "3 celery ribs", "1 tbsp butter")).toEqual(["beef", "cow"]);
    expect(of("Carnitas", "3 lb pork shoulder", "1 orange")).toEqual(["pork", "orange"]);
    expect(of("Three-Bean Chili", "1 egg")).toEqual(["pepper", "beans"]);
    expect(of("Cake", "1 tsp vanilla bean paste", "8 oz green beans")).toEqual([]);
    expect(of("Creamed Corn")).toEqual(["corn"]);
    expect(of("Soup", "4 cups chicken broth", "1 cup coconut milk", "2 tbsp peanut butter", "1 tsp fish sauce")).toEqual([]);
  });

  test("the same evergreen every time, and every drawing is there", () => {
    expect(evergreenOf("abc")).toBe(evergreenOf("abc"));
    for (const name of [...EVERGREENS, ...INGREDIENTS]) expect(existsSync(`src/client/art/ingredients/${name}.webp`)).toBe(true);
  });
});
