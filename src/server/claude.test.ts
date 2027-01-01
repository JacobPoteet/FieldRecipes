import { describe, expect, test } from "vitest";
import { Claude, ClaudeError, envFor, findClaude, place, settle, type Run } from "./claude.ts";
import { recipeOf } from "./parse.ts";

const recipe = recipeOf({ id: "x", at: 0, zone: null, tags: [], photos: 0, body: "# Eggs\nIngredients:\n- 2 eggs\n- Salt\n- Parsley\nDirections:\n1. Beat the eggs.\n2. Fry in “good” butter, then salt." });
const all = (...steps: { step: number; words: string }[][]) => steps.map((steps, i) => ({ ingredient: i + 1, steps }));
const text = "Fry in “good” butter, then salt.";

describe("holding Claude to the recipe", () => {
  test("keeps the uses and finds their words", () => {
    const check = settle(recipe, { uses: all([{ step: 1, words: "the EGGS" }], [{ step: 2, words: "salt" }], []), unlisted: [{ name: "butter", step: 2, words: "\"good\"  butter" }], slips: [] }, 5)!;
    expect(check).toMatchObject({ by: "claude", at: 5, uses: [[{ step: 0, at: 5, end: 13 }], [{ step: 1 }], []] });
    expect(text.slice(check.unlisted[0]!.at, check.unlisted[0]!.end)).toBe("“good” butter");
  });

  test("an ingredient named in full is used, whatever Claude says", () => {
    expect(settle(recipe, { uses: all([], [], []), unlisted: [], slips: [] }, 0)!.uses.map((uses) => uses.length)).toEqual([1, 1, 0]);
  });

  test("a misquoted use keeps its step, and one in no step goes", () => {
    expect(settle(recipe, { uses: all([{ step: 1, words: "x" }], [{ step: 2, words: "salt" }], [{ step: 9, words: "salt" }]), unlisted: [], slips: [] }, 0)!.uses).toEqual([[{ step: 0, at: 0, end: 0 }], [{ step: 1, at: 27, end: 31 }], []]);
  });

  test("drops what the directions never say, and what is listed after all", () => {
    expect(settle(recipe, { uses: all([], [], []), unlisted: [{ name: "Cheese", step: 2, words: "cheese" }, { name: "Salt", step: 2, words: "salt" }], slips: [] }, 0)!.unlisted).toEqual([]);
  });

  test("a slip is one word, put right by a letter or two", () => {
    const at = (part: "title" | "ingredient" | "step" | "note", number: number, word: string, fix: string) => ({ part, number, word, fix });
    const slips = (...slips: ReturnType<typeof at>[]) => settle(misspelled, { uses: [{ ingredient: 1, steps: [] }], unlisted: [], slips }, 0)!.slips;
    const misspelled = recipeOf({ id: "x", at: 0, zone: null, tags: [], photos: 0, body: "# Bannana Bread\nIngredients:\n- 2 cups flower\nDirections:\n1. Browse the brow, quick-like.\nNotes:\n- Freezes grate" });
    expect(slips(at("title", 1, "Bannana", "Banana"), at("ingredient", 1, "flower", "flour"), at("note", 1, "grate", "great"))).toEqual([
      { part: "title", place: 0, at: 0, end: 7, fix: "Banana" },
      { part: "item", place: 0, at: 7, end: 13, fix: "flour" },
      { part: "note", place: 0, at: 8, end: 13, fix: "great" },
    ]);
    // The word alone, and not the start of another.
    expect(slips(at("step", 1, "brow", "brown"))[0]).toMatchObject({ at: 11, end: 15 });
    // Rewording, an amount, a capital or a hyphen, and words that are not there.
    expect(slips(at("step", 1, "quick-like", "rapidly"), at("ingredient", 1, "2", "3"), at("ingredient", 1, "2 cups", "2 cup"), at("step", 1, "browse", "Browse"), at("step", 1, "quick-like", "quicklike"), at("step", 1, "Browse the", "Brown"), at("step", 9, "brow", "brown"), at("step", 1, "sear", "sea"))).toEqual([]);
  });

  test("an answer that skips an ingredient is no answer", () => {
    expect(settle(recipe, { uses: all([], []), unlisted: [], slips: [] }, 0)).toBeNull();
  });

  test("words with signs in them are only words", () => {
    expect(place("Add 1/2 cup (4 oz.) more", "(4 oz.)")).toEqual({ at: 12, end: 19 });
    expect(place("Add", " ")).toBeNull();
  });
});

describe("asking", () => {
  const answering = (stdout: unknown, error: Error | null = null, stderr = ""): Run => async () => ({ error, stdout: JSON.stringify(stdout), stderr });

  test("the recipe goes in through stdin and never as an argument", async () => {
    let asked: { args: string[]; input?: string } | null = null;
    const claude = new Claude(async (args, { input }) => {
      asked = { args, input };
      return { error: null, stdout: JSON.stringify({ is_error: false, structured_output: { uses: all([], [], []), unlisted: [], slips: [] } }), stderr: "" };
    });
    await claude.check(recipe);
    expect(asked!.args.join(" ")).not.toContain("Parsley");
    expect(asked!.input).toContain("3. Parsley");
    expect(asked!.args[asked!.args.indexOf("--tools") + 1]).toBe("");
  });

  test.each([
    [answering({ is_error: true, result: "Not logged in · Please run /login" }, new Error("exit 1")), /signed out/, true],
    [answering({ is_error: true, result: "Failed to authenticate. API Error: 401 OAuth token has expired" }), /signed out/, true],
    [answering({ is_error: true, result: "You've hit your usage limit" }), /usage limit/, false],
    [answering({ is_error: false, result: "", structured_output: { uses: [] } }), /did not cover/, false],
    [answering("nonsense"), /does not know/, false],
    [async () => ({ error: null, stdout: "", stderr: "" }), /without a word/, false],
  ])("says what went wrong", async (run, words, signedOut) => {
    const error = await new Claude(run).check(recipe).catch((error: unknown) => error);
    expect(error).toBeInstanceOf(ClaudeError);
    expect((error as ClaudeError).message).toMatch(words);
    expect((error as ClaudeError).signedOut).toBe(signedOut);
    expect((error as ClaudeError).halts).toBe(/signed out|limit|does not know/.test((error as ClaudeError).message));
  });

  test("a saved token and an API key stay behind, so the sign-in is what runs", () => {
    expect(envFor({ PATH: "p", CLAUDE_CODE_OAUTH_TOKEN: "t", ANTHROPIC_API_KEY: "k", CLAUDE_CONFIG_DIR: "c" })).toEqual({ PATH: "p", CLAUDE_CONFIG_DIR: "c" });
  });

  test("is found where its installer puts it", () => {
    const at = "C:\\Users\\a\\.local\\bin\\claude.exe";
    expect(findClaude({ PATH: "C:\\x", USERPROFILE: "C:\\Users\\a" }, "win32", (path) => path === at)).toBe(at);
  });
});
