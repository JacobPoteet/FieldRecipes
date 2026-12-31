import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

// Stands in for Claude Code, through FIELD_RECIPES_CLAUDE. It knows two recipes
// from sample-recipes.ts, the tomato soup and the fried rice, and says every
// ingredient of any other is used in the first step. A file called signed-out in
// CLAUDE_CONFIG_DIR makes it answer as the real one does then. It also sorts and
// tidies drafts, by rules as plain as these.

const recipe = readFileSync(0, "utf8");
const signedOut = existsSync(join(process.env.CLAUDE_CONFIG_DIR ?? ".", "signed-out"));

setTimeout(() => {
  if (signedOut) {
    say({ type: "result", subtype: "success", is_error: true, result: "Not logged in · Please run /login" });
    process.exit(1);
  }
  if (recipe.includes("<rough>")) return answer(sorted(recipe.split("<rough>")[1]!.split("</rough>")[0]!));
  if (recipe.includes("<asked>")) return answer({ questions: recipe.includes("How long") ? [] : ["How long does it cook?"] });
  if (recipe.includes("<answers>")) return answer(answered());
  if (/^(title|yields|ingredient|step|note) \d+: /m.test(recipe)) return answer(tidied());
  const count = recipe.slice(recipe.indexOf("Ingredients"), recipe.indexOf("Directions")).match(/^\d+\. /gm)?.length ?? 0;
  const soup = recipe.includes("Weeknight Tomato Soup");
  const known = soup
    ? ([[1, "olive oil"], [2, "onion"], null, [3, "crushed tomatoes"], [3, "broth"], [4, "cream"], null] as const)
    : recipe.includes("Fried Rice")
      ? ([[2, "rice"], [1, "eggs"], [3, "soy sauce"], null, [2, "peas"], null, null] as const)
      : null;
  const uses = Array.from({ length: count }, (_, i) => {
    const step = known ? known[i] : ([1, "not a quotation"] as const);
    return { ingredient: i + 1, steps: step ? [{ step: step[0], words: step[1] }] : [] };
  });
  const unlisted = soup ? [{ name: "Grilled cheese", step: 5, words: "grilled cheese" }, { name: "Red pepper flakes", step: 5, words: "red pepper flakes" }] : [];
  const slips = soup ? [{ part: "step", number: 3, word: "Simer", fix: "Simmer" }] : [];
  answer({ uses, unlisted, slips });
}, Number(process.env.CLAUDE_CONFIG_DIR ? 300 : 0));

function answer(structured_output: unknown): void {
  say({ type: "result", subtype: "success", is_error: false, result: "", structured_output });
}

// The first line is the title, lines that begin with a number are ingredients,
// and the rest are steps.
function sorted(rough: string) {
  const [title = "", ...lines] = rough.split("\n").map((line) => line.trim()).filter(Boolean);
  const isFood = (line: string) => /^[\d½¼¾]/.test(line);
  return { title, yields: "", ingredients: lines.filter(isFood), steps: lines.filter((line) => !isFood(line)), notes: [] };
}

// Corrects "teh" and "tbsp", splits a step at "; then", and asks how hot when
// a step names the oven and no degrees.
function linesIn() {
  return [...recipe.matchAll(/^(title|yields|ingredient|step|note) (\d+): (.*)$/gm)].map(([, part, number, text]) => ({ part, number: Number(number), text: text! }));
}

// What goes in it is ingredients at the commas, how to make it is steps, and
// how long goes on the end of the last step.
function answered() {
  const lines = linesIn();
  const [of, told] = [(part: string) => lines.filter((line) => line.part === part).map(({ text }) => text), (about: string) => new RegExp(`Q: ${about}.*\\nA: (.*)`).exec(recipe)?.[1] ?? ""];
  const [steps, long] = [[...of("step"), ...told("How do you").split(". ").filter(Boolean)], told("How long")];
  if (long && steps.length > 0) steps.push(`${steps.pop()} for ${long}`);
  return { title: of("title")[0] ?? "", yields: "", ingredients: [...of("ingredient"), ...told("What goes").split(", ").filter(Boolean)], steps, notes: of("note") };
}

function tidied() {
  const lines = linesIn();
  return {
    changes: lines.flatMap(({ part, number, text }) => {
      const to = text.replace(/\bteh\b/g, "the").replace(/\btbsp\b/g, "tablespoons").split(/; then /);
      return to.join("; then ") === text && to.length === 1 ? [] : [{ part, number, to: to.map((line, i) => (i > 0 ? line.charAt(0).toUpperCase() + line.slice(1) : line)) }];
    }),
    questions: lines.flatMap(({ part, number, text }) => (part === "step" && /oven/i.test(text) && !/\d/.test(text) ? [{ part, number, question: "How hot should the oven be?" }] : [])),
  };
}

function say(answer: unknown): void {
  process.stdout.write(`${JSON.stringify(answer)}\n`);
}
