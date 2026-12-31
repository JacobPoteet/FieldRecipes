import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

// Stands in for Claude Code, through FIELD_RECIPES_CLAUDE. It knows two recipes
// from sample-recipes.ts, the tomato soup and the fried rice, and says every
// ingredient of any other is used in the first step. A file called signed-out in
// CLAUDE_CONFIG_DIR makes it answer as the real one does then.

const recipe = readFileSync(0, "utf8");
const signedOut = existsSync(join(process.env.CLAUDE_CONFIG_DIR ?? ".", "signed-out"));

setTimeout(() => {
  if (signedOut) {
    say({ type: "result", subtype: "success", is_error: true, result: "Not logged in · Please run /login" });
    process.exit(1);
  }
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
  say({ type: "result", subtype: "success", is_error: false, result: "", structured_output: { uses, unlisted, slips } });
}, Number(process.env.CLAUDE_CONFIG_DIR ? 300 : 0));

function say(answer: unknown): void {
  process.stdout.write(`${JSON.stringify(answer)}\n`);
}
