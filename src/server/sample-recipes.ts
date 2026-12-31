// Recipes written for the tests and the demo, in the shapes real entries take.
// None of them is anyone's family recipe. `photos` is how many are attached.

export type Sample = { id: string; date: string; tags: string[]; photos: number; body: string };

const entry = (id: string, date: string, tags: string[], photos: number, body: string): Sample => ({ id, date, tags, photos, body: body.trim() });

export const SAMPLES: Sample[] = [
  entry("tomato-soup", "2026-11-14T18:00:00Z", ["#Recipe"], 1, `
# Weeknight Tomato Soup
*Yields: 4 Servings*

---

###### Ingredients:
- 2 tablespoons olive oil
- 1 yellow onion, chopped
- 3 cloves garlic, minced
- 1 can (28 oz) crushed tomatoes
- 2 cups vegetable broth
- 1/2 cup heavy cream
- 1 small bunch fresh basil

---

###### Directions:
1. Warm **2 tablespoons olive oil** in a heavy pot over medium heat.
2. Add **1 chopped onion** and cook until soft, about 8 minutes.
3. Pour in **28 oz crushed tomatoes** and **2 cups broth**. Simer for 20 minutes.
4. Blend until smooth, then stir in **½ cup cream**.
5. Serve with grilled cheese and a pinch of red pepper flakes.

---

###### Notes:
- Freezes well without the cream.
`),
  entry("oat-bars", "2026-10-03T15:00:00Z", ["#Recipe", "#Baking"], 1, `
# Blackberry Oat Bars
*Yields: 12 Bars*

---

###### Ingredients:
Filling:
- 3 cups blackberries
- 2 tablespoons sugar
- 1 tablespoon cornstarch

Oat Crust:
- 2 cups rolled oats
- 1 cup all-purpose flour
- 3/4 cup brown sugar
- 1 stick butter, melted

---

###### Directions:
1. Heat the oven to 350 degrees and line an 8-inch pan with parchment.
2. Combine all the filling ingredients in a bowl.
3. Mix the oat crust ingredients until crumbly. Press two thirds into the pan.
4. Spread the filling over the crust and crumble the rest on top.
5. Bake for 40 minutes, until brown at the edges. Cool before cutting.
`),
  entry("fried-rice", "2026-09-28T23:00:00Z", ["#Recipe"], 1, `
# Clean-Out-the-Fridge Fried Rice
*Yields: 3 Servings*

---

###### Ingredients:
Core:
- 3 cups cold rice
- 2 eggs
- 1 1/2 tablespoons soy sauce

Extras:
- Green beans - blanch these first
- Peas
- Shredded cabbage
- Kimchi (optional)

---

###### Directions:
1. Scramble the eggs and set them aside.
2. Fry the rice over high heat until it crackles. Add the peas and any other extras.
3. Stir in the soy sauce and the eggs.
`),
  entry("skillet-hash", "2026-09-20T13:00:00Z", ["#Recipe"], 0, `
# Sunday Skillet Hash

---

###### Ingredients:
- •   1 lb potatoes, cubed
- •   1/2 lb breakfast sausage
- •   1 bell pepper
- •   4 eggs
- •   Salt and pepper

---

###### Directions:
1. Fry the potatoes until crisp and set them aside.
2. Brown the sausage with the pepper.
3. Return the potatoes, season, and crack the eggs on top. Cover for 4 minutes.
`),
  entry("bean-chili", "2026-08-30T22:00:00Z", ["#Recipe"], 2, `
# Three-Bean Chili
* * *
###### Ingredients:
- Black beans

- Kidney beans

- Pinto beans

- Onion

- Chili powder



Tips:
- Better the next day


* * *
###### Directions:
![](dayone-moment://SAMPLE1)
`),
  entry("lentil-curry", "2026-07-11T23:00:00Z", ["#Recipe"], 1, `
# Red Lentil Curry
###### Ingredients:
- Red lentils
- Coconut milk
- Curry powder
- Ginger
###### Directions:
`),
  ...["Lemon Herb Chicken", "Peach Cobbler", "Corn Chowder", "Fish Tacos"].map((title, i) => entry(`bare-${i}`, `2026-0${6 - i}-08T22:30:00Z`, ["#Recipe"], 1, `# ${title}\n* * *\n###### Ingredients:\n* * *\n###### Directions:\n* * *\n###### Notes\n![](dayone-moment://BARE${i})`)),
  entry("untitled", "2026-02-19T00:10:00Z", [], 1, "![](dayone-moment://SAMPLE2)"),
];
