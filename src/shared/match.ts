import type { Check, Use } from "./check.ts";
import { itemsOf, textOf, type Recipe } from "./recipe.ts";

// Finds each ingredient in the directions by its words alone. It leans towards
// saying an ingredient is used: someone reads what it misses as "you forgot
// this", so a wrong answer there costs more than a gap it stays quiet about.
// Claude's check (src/server/claude.ts) covers what words alone cannot.

type Token = { word: string; at: number; end: number };

const words = (list: string) => new Set(list.split(/\s+/).filter(Boolean).map(singular));

const UNITS = words(`cup c teaspoon tsp tablespoon tbsp tbs t ounce oz fl fluid pound lb lbs gram g gr kg kilogram ml milliliter liter litre l quart qt pint pt gallon gal
  can jar bag box package pkg packet container carton bottle bunch head clove stalk sprig slice stick piece pinch dash handful splash drizzle knob inch cm mm sheet fillet strip rib ear cube wedge
  half quarter third x`);
const HOW = words(`a an the of or and from up with without into in on for to as if more less about around plus per each other any some few several your my
  fresh freshly frozen dried dry raw cooked uncooked cold warm hot cool cooled room temperature softened melted thawed chilled
  chopped diced minced sliced shredded grated crushed ground cubed halved quartered peeled seeded pitted cored trimmed drained rinsed squeezed beaten sifted packed toasted roasted cut torn crumbled julienned zested juiced divided separated grilled fried poached baked steamed scrambled
  finely coarsely roughly thinly lightly slightly very extra
  large medium small big little jumbo mini thick thin whole boneless skinless bone skin lean ripe unripe firm soft
  optional taste needed desired garnish serving topping favorite preferred store bought homemade good quality organic
  unsalted salted low reduced sodium fat free style brand cook sharp mild`);
// A unit, or a word about how something is prepared.
export const isMeasure = (word: string): boolean => UNITS.has(singular(word)) || HOW.has(singular(word));
// These say which one, and mean nothing alone: "until brown" is not the sugar.
const WHICH = words(`red green yellow orange white black brown golden purple dark light sweet sour hot spicy smoked heavy all purpose baking cooking table kosher sea virgin baby fire long short grain wide hard instant`);

// "Add the chicken" is not the chicken broth.
const LIQUIDS = words("broth stock bouillon");

const KINDS: readonly [RegExp, Set<string>][] = [
  [/^(spice|seasoning)$/, words(`salt pepper paprika cumin turmeric cayenne chili chilli oregano thyme rosemary basil sage coriander cinnamon nutmeg clove allspice cardamom saffron ginger mustard garlic onion bay marjoram dill parsley curry masala seasoning powder flake spice herb`)],
  [/^herb$/, words(`oregano thyme rosemary basil sage cilantro coriander marjoram dill parsley mint chive tarragon bay herb`)],
  [/^(vegetable|veggie|veg)$/, words(`onion shallot leek carrot celery pepper broccoli cauliflower cabbage spinach kale zucchini squash corn pea bean potato tomato mushroom asparagus eggplant sprout cucumber lettuce radish beet turnip parsnip okra vegetable veggie`)],
  [/^(meat|protein)$/, words(`beef pork chicken turkey lamb veal sausage bacon ham steak brisket roast thigh breast meat`)],
  [/^(pasta|noodle)$/, words(`pasta noodle spaghetti linguine fettuccine penne rigatoni ziti rotini farfalle macaroni lasagna tortellini ravioli gnocchi orzo ramen udon soba shell bucatini`)],
  [/^cheese$/, words(`cheese cheddar mozzarella parmesan parmigiano pecorino romano gruyere swiss provolone feta ricotta monterey gouda asiago`)],
];

function singular(word: string): string {
  const odd: Record<string, string> = { leaves: "leaf", halves: "half", loaves: "loaf", tomatoe: "tomato", potatoe: "potato", veggies: "veggie" };
  if (odd[word]) return odd[word];
  if (word.length < 4 || /(ss|us|is)$/.test(word)) return word;
  if (/ies$/.test(word)) return `${word.slice(0, -3)}y`;
  if (/(oes|shes|ches|xes|sses)$/.test(word)) return word.slice(0, -2);
  return word.endsWith("s") ? word.slice(0, -1) : word;
}

const plain = (text: string) => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

// Places are in the text as given, which `plain` would move, so each word is
// made plain by itself.
function tokensOf(text: string): Token[] {
  return [...text.matchAll(/\p{L}[\p{L}\p{M}]*(?:['’]\p{L}+)?/gu)].map(({ 0: found, index }) => ({ word: singular(plain(found).replace(/['’]s?$|['’]/g, "")), at: index, end: index + found.length }));
}

// "Half and half" is one thing, and neither word means it alone. The same
// length, so that places in the text still hold.
const joined = (text: string) => text.replace(/\bhalf[\s-](?:and|&|n)[\s-]half\b/gi, (same) => "halfandhalf".padEnd(same.length));

// `main` for the ingredient itself. What follows a comma may be another one,
// as in "rosemary, thyme", or only how to prepare it. What follows a dash is a
// remark, and so is anything long.
export type Name = { words: string[]; main: boolean };

// What an ingredient goes by: "2 boneless chicken thighs, cut up" is chicken
// thigh, and "butter or oil" is either. Never empty for a line with a word in it.
export function namesOf(item: string): Name[] {
  const text = joined(item).replace(/\([^)]*\)?/g, " ");
  const names: Name[] = [];
  for (const clause of text.split(/\s[-–—]\s?/).find((part) => tokensOf(part).length > 0)?.split(/[,;:]/) ?? []) {
    const main = names.length === 0;
    for (const part of clause.replace(/\b(to (top|garnish|serve|taste|finish)|for|as needed)\b.*/i, "").split(/\bor\b|\band\b|[&/+]/i)) {
      const words = tokensOf(part).map(({ word }) => word).filter((word) => !UNITS.has(word) && !HOW.has(word));
      if (words.length > 0 && (main || words.length < 3)) names.push({ words, main });
    }
  }
  if (names.length > 0) return names;
  const all = tokensOf(item).map(({ word }) => word);
  return all.length > 0 ? [{ words: all, main: true }] : [];
}

export type Found = Use & { whole: boolean };

// Every use of each ingredient. `whole` when the step gives its full name, so
// "olive oil" and not only "oil".
export function findByName(recipe: Pick<Recipe, "groups" | "steps">): Found[][] {
  const items = itemsOf(recipe).map((item) => ({ names: namesOf(item) }));
  const found: Found[][] = items.map(() => []);
  const loose: (Found | undefined)[] = items.map(() => undefined);
  let next = 0;
  const groups = recipe.groups.map(({ name, items }) => ({ name: name ? tokensOf(name).map(({ word }) => word).filter((word) => !HOW.has(word)) : [], places: items.map(() => next++) }));

  recipe.steps.forEach((line, step) => {
    const tokens = tokensOf(joined(textOf(line)));
    const credit = (place: number, from: Token, to: Token, whole: boolean) => {
      if (!found[place]!.some((use) => use.step === step && use.at === from.at)) found[place]!.push({ step, at: from.at, end: to.end, whole });
    };

    for (let i = 0; i < tokens.length; ) {
      const token = tokens[i]!;
      const reach = items.map(({ names }) => longest(names, tokens, i));
      const most = Math.max(0, ...reach.map(({ length }) => length));
      if (most > 0) {
        const best = reach.flatMap((each, place) => (each.length === most ? [{ place, ...each }] : []));
        // "Onion" is the onion when there is one, and not the onion powder.
        // "Pepper" may still be the bell pepper beside the salt and pepper.
        const named = best.some((each) => each.whole);
        for (const each of best) if (!named || each.whole || each.head) credit(each.place, token, tokens[i + most - 1]!, each.whole);
      }
      for (const [says, kind] of KINDS) {
        if (!says.test(token.word)) continue;
        items.forEach(({ names }, place) => names.some(({ words }) => words.some((word) => kind.has(word))) && credit(place, token, token, false));
      }
      i += Math.max(1, most);
    }

    // "Combine all the filling ingredients" is every one of the filling's, and
    // "add the seasonings" is that group's. Said later on, it is only what they
    // made, so it counts for an ingredient with no better use.
    const said = new Set(tokens.map(({ word }) => word));
    const named = groups.filter(({ name }) => name.some((word) => said.has(word) && !WHICH.has(word)));
    const all = /\bingredients?\b|\beverything\b|\bthe rest\b|\ball remaining\b/i.exec(textOf(line));
    const spelled = named.filter(({ name }) => name.every((word) => said.has(word)));
    for (const { name, places } of all ? (named.length > 0 ? named : groups) : spelled) {
      const first = tokens.find(({ word }) => word === name[0]);
      const [at, end] = all ? [all.index, all.index + all[0].length] : [first!.at, first!.end];
      for (const place of places) loose[place] ??= { step, at, end, whole: false };
    }
  });
  return found.map((uses, place) => (uses.length > 0 ? uses.sort((a, b) => a.step - b.step || a.at - b.at) : loose[place] ? [loose[place]] : []));
}

// The longest stretch of any of the names that the tokens from `i` spell out.
// `head` when it takes in the last word, which says what the thing is.
function longest(names: readonly Name[], tokens: readonly Token[], i: number): { length: number; whole: boolean; head: boolean } {
  let best = { length: 0, whole: false, head: false };
  for (const { words, main } of names) {
    for (let from = 0; from < words.length; from++) {
      let length = 0;
      while (from + length < words.length && tokens[i + length]?.word === words[from + length]) length++;
      const all = length === words.length;
      if (length === 0 || (!all && words.slice(from, from + length).every((word) => WHICH.has(word)))) continue;
      const last = words.at(-1)!;
      if (LIQUIDS.has(last) && from + length < words.length) continue;
      const whole = all && main;
      if (length > best.length || (length === best.length && whole)) best = { length, whole, head: from + length === words.length };
    }
  }
  return best;
}

// The check that needs no Claude.
export const byName = (recipe: Recipe): Check => ({ by: "name", at: null, uses: findByName(recipe).map((uses) => uses.map(({ step, at, end }) => ({ step, at, end }))), unlisted: [], slips: [] });
