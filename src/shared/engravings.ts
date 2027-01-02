import type { Recipe } from "./recipe.ts";

// Which engravings stand beside a recipe's name: what it is made from, and never
// anything it does not use. The drawings are in src/client/art/ingredients.

// Words that call for each drawing, in the order a name's own words are drawn.
// Plain "pepper" is the spice, which has none.
const WORDS = {
  chicken: /\b(chickens?|hens?)\b/,
  turkey: /\bturkeys?\b/,
  fish: /\b(fish|salmon|trout|cod|tuna|halibut|tilapia|catfish|snapper)\b/,
  crab: /\b(crabs?|crab ?meat)\b/,
  pork: /\b(pork|ham|bacon|pancetta|prosciutto)\b/,
  beef: /\b(beef|steaks?|brisket|sirloin|chuck roast|short ribs?|prime ribs?)\b/,
  tomato: /\btomato(es)?\b|\bmarinara\b|\bketchup\b/,
  pepper: /\b(bell|sweet|red|green|yellow|hot|chil[ei]|cayenne|serrano|poblano) peppers?\b|\bchil(i|e|li)(es|s)?\b|\bjalape[nñ]os?\b|\bcayenne\b|\bpaprika\b/,
  garlic: /\bgarlic\b/,
  lemon: /\b(lemon|lime|citrus)s?\b/,
  orange: /\b(oranges?|clementines?|tangerines?|mandarins?)\b/,
  blackberry: /\b(black|rasp|boysen)berr(y|ies)\b/,
  strawberry: /\bstrawberr(y|ies)\b/,
  cranberry: /\bcranberr(y|ies)\b/,
  currant: /\bcurrants?\b/,
  peach: /\b(peach(es)?|nectarines?)\b/,
  apricot: /\bapricots?\b/,
  cherry: /\bcherr(y|ies)\b/,
  apple: /\b(apples?|cider|applesauce)\b/,
  grapes: /\b(grapes?|raisins?|wine)\b/,
  gourds: /\b(squash|pumpkins?|zucchinis?|gourds?)\b/,
  eggplant: /\b(eggplants?|aubergines?)\b/,
  beans: /\b(beans?|chickpeas?)\b/,
  mushroom: /\b(mushrooms?|shiitakes?|portobellos?|creminis?)\b/,
  sprouts: /\bbrussels? sprouts?\b/,
  cauliflower: /\bcauliflowers?\b/,
  broccoli: /\bbroccoli\b/,
  cabbage: /\b(cabbages?|sauerkraut|kimchi|coleslaw|slaw)\b/,
  carrot: /\bcarrots?\b/,
  beet: /\bbeets?\b/,
  corn: /\b(corn|cornmeal|masa|polenta|grits|hominy)\b/,
  peas: /\bpeas?\b/,
  artichoke: /\bartichokes?\b/,
  cacao: /\b(cocoa|cacao|chocolate)\b/,
  coffee: /\b(coffee|espresso)\b/,
  almond: /\balmonds?\b/,
  cashew: /\bcashews?\b/,
  chestnut: /\bchestnuts?\b/,
  thyme: /\bthyme\b/,
  fennel: /\bfennel\b/,
  anise: /\b(anise|aniseed)\b/,
  bay: /\bbay lea(f|ves)\b/,
  onion: /\b(onions?|shallots?)\b/,
  buckwheat: /\b(buckwheat|soba)\b/,
  rice: /\b(rice|risotto)\b/,
  olive: /\bolives?\b/,
  bee: /\bhoney\b/,
  eggs: /\beggs?\b/,
  cow: /\b(milk|buttermilk|cream|butter|cheese|yogurt|cheddar|mozzarella|parmesan|ricotta)\b/,
  wheat: /\b(flour|wheat|bread|pasta|spaghetti|noodles?|tortillas?)\b/,
} satisfies Record<string, RegExp>;
export type Ingredient = keyof typeof WORDS;
export const INGREDIENTS = Object.keys(WORDS) as Ingredient[];

// Something else by the same name: a broth is not a bird, and a rib of celery is
// not beef.
const NOT = new RegExp(
  `\\b(${[
    "corn ?starch|corn syrup|corned",
    "(wine|rice|cider) vinegar",
    "(chicken|turkey|beef|pork|fish|crab) (broth|stock|bouillon|base|sauce|seasoning|boil)",
    "(coconut|almond|oat|soy|rice|cashew) (milk|cream)",
    "(peanut|almond|cashew|apple|cocoa|cacao) butter",
    "butter lettuce|cream of tartar|(butter|green|string|vanilla|coffee|espresso|cocoa|cacao|black bean|bean) (beans?|sprouts?|sauce)|egg (noodles?|rolls?|wash)",
  ].join("|")})\\b`,
  "g",
);

const drawnIn = (text: string): Ingredient[] => {
  const words = text.toLowerCase().replace(NOT, "");
  return INGREDIENTS.filter((each) => WORDS[each].test(words));
};

// Two at most, for the two sides of the name. What the recipe is called after
// comes first, then its ingredients, with what is in most dishes last.
const COMMON: ReadonlySet<Ingredient> = new Set(["wheat", "olive", "onion", "garlic", "eggs", "cow", "bee"]);
export function engravingsOf({ title, groups }: Pick<Recipe, "title" | "groups">): Ingredient[] {
  const listed = groups.flatMap(({ items }) => items.flatMap(drawnIn));
  const rare = (common: boolean) => listed.filter((each) => COMMON.has(each) === common);
  return [...new Set([...drawnIn(title ?? ""), ...rare(false), ...rare(true)])].slice(0, 2);
}

// The evergreen over the name. Always the same one for the same recipe.
export const EVERGREENS = ["hemlock", "fir", "pinyon", "larch", "lodgepole", "spruce"] as const;
export type Evergreen = (typeof EVERGREENS)[number];
export const evergreenOf = (id: string): Evergreen => EVERGREENS[[...id].reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)!) >>> 0, 7) % EVERGREENS.length]!;
