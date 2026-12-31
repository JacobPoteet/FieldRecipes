import { expect, test } from "vitest";
import { amountBefore, amountIn, figuresIn, remarkIn, valuesIn } from "./amounts.ts";

test.each([
  ["1 3/4 cups flour", "1 3/4"],
  ["1-1/2 cups flour", "1-1/2"],
  ["½ teaspoon salt", "½"],
  ["1¾ cups milk", "1¾"],
  ["2-3 teaspoons curry powder", "2-3"],
  ["2 to 3 onions", "2 to 3"],
  ["1/2 to 1 1/2 cups water", "1/2 to 1 1/2"],
  ["28oz tomatoes", "28"],
  ["1.5 lb beef", "1.5"],
  ["80/20 beef", "80/20"],
  ["2% milk", ""],
  ["1/2-inch ginger", ""],
  ["Onions", ""],
])("%j opens with the amount %j", (item, amount) => {
  expect(item.slice(0, amountIn(item))).toBe(amount);
});

test("a fraction keeps its whole number, however it is written", () => {
  const said = (text: string) => figuresIn(text).map((each) => ("text" in each ? each.text : `<${each.whole}|${each.top}/${each.bottom}>`)).join("");
  expect(["1 3/4 cups", "1-1/2 cups", "½ cup", "1½ cups", "about 1/2 cup or 3 1⁄4", "2 (14 1/2 oz) cans", "15/16 inch"].map(said)).toEqual(["<1|3/4> cups", "<1|1/2> cups", "<|1/2> cup", "<1|1/2> cups", "about <|1/2> cup or <3|1/4>", "2 (<14|1/2> oz) cans", "<|15/16> inch"]);
  expect(["11/12/2026", "28 oz", "350"].map(said)).toEqual(["11/12/2026", "28 oz", "350"]);
});

test("a remark begins at its dash, and an amount after one is no remark", () => {
  const cut = (item: string) => item.slice(remarkIn(item));
  expect(["Green beans - precooked slightly", "Kidney beans -last", "Chili powder -1/4 cup +", "all-purpose flour"].map(cut)).toEqual([" - precooked slightly", " -last", "", ""]);
});

test.each([
  ["Add 2 cups warm broth", "broth", "2 cups warm "],
  ["Whisk 1 3/4 cups flour", "flour", "1 3/4 cups "],
  ["Fry ½ chopped onion", "onion", "½ chopped "],
  ["Wait 5 minutes, then add broth", "broth", null],
  ["Cook 10 minutes with broth", "broth", null],
  ["Add the broth", "broth", null],
  ["Heat to 350 degrees butter", "butter", null],
])("%j has an amount before %j", (text, food, amount) => {
  const at = text.indexOf(food);
  const from = amountBefore(text, at);
  expect(from === null ? null : text.slice(from, at)).toBe(amount);
});

test("numbers are the same however they are written", () => {
  expect(valuesIn("1 1/2 cups and ½ lb at 1,000")).toEqual([0.5, 1.5, 1000]);
  expect(valuesIn("1.5")).toEqual(valuesIn("1½"));
  expect(valuesIn("2-3 eggs, 14.5 oz")).toEqual([2, 3, 14.5]);
});
