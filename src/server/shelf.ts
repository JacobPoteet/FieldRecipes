import { createHash } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import type { Check, Journal, Shelf, Shelved } from "../shared/check.ts";
import { findByName } from "../shared/match.ts";
import { itemsOf, textOf, type Recipe } from "../shared/recipe.ts";
import { Claude, VERSION } from "./claude.ts";
import { DayOne } from "./dayone.ts";
import { recipeOf } from "./parse.ts";
import { replaceFile } from "./replace-file.ts";

// The recipes and what is known of each. Day One holds the recipes; the only
// things kept here, in `home`, are which journal they are in (settings.json),
// what Claude found (checks.json), which it can always find again, and the
// findings marked as fine (fine.json), which nobody can.

const JOURNAL = "recipes";

const settings = z.object({ journal: z.string().nullable() });
const use = z.object({ step: z.number(), at: z.number(), end: z.number() });
const slip = z.object({ part: z.enum(["title", "item", "step", "note"]), place: z.number(), at: z.number(), end: z.number(), fix: z.string() });
const checks = z.record(z.string(), z.object({ by: z.literal("claude"), at: z.number(), uses: z.array(z.array(use)), unlisted: z.array(use.extend({ name: z.string() })), slips: z.array(slip) }));
const fine = z.record(z.string(), z.array(z.string()));

export class ShelfError extends Error {}

type Options = { home: string; dayone?: DayOne; claude?: Claude };

export class Shelves {
  #home: string;
  #dayone: DayOne;
  #claude: Claude;
  #checks: Promise<Record<string, Check>> | null = null;
  // Writes run one after another, each with everything known by then.
  #writes: Promise<void> = Promise.resolve();
  #marks: Promise<unknown> = Promise.resolve();
  // Checks under way, so a second press waits for the first.
  #checking = new Map<string, Promise<Check>>();

  constructor({ home, dayone = new DayOne(), claude = new Claude() }: Options) {
    this.#home = home;
    this.#dayone = dayone;
    this.#claude = claude;
  }

  // Read afresh from Day One's copy on this PC each time, so nothing here goes
  // stale.
  async shelf(): Promise<Shelf> {
    const { journal, choices } = await this.#journal();
    if (!journal) return { journal, choices, recipes: [] };
    const [known, fine] = [await this.#known(), (await this.#fine()) ?? {}];
    const recipes = (await this.#dayone.entries(journal.id)).map(recipeOf);
    return { journal, choices, recipes: recipes.map((recipe): Shelved => ({ ...recipe, check: checkable(recipe) ? (known[keyOf(recipe)] ?? byName(recipe)) : null, fine: fine[recipe.id] ?? [] })) };
  }

  async sync(): Promise<Shelf> {
    await this.#dayone.sync();
    return this.shelf();
  }

  async choose(id: string): Promise<Shelf> {
    if (!(await this.#dayone.journals()).some((journal) => journal.id === id)) throw new ShelfError("Day One no longer has that journal.");
    await this.#save("settings.json", { journal: id });
    return this.shelf();
  }

  async check(id: string): Promise<Check> {
    const { journal } = await this.#journal();
    const entry = journal && (await this.#dayone.entries(journal.id)).find((each) => each.id === id);
    if (!entry) throw new ShelfError("That recipe is no longer in Day One.");
    const recipe = recipeOf(entry);
    if (!checkable(recipe)) throw new ShelfError("A recipe needs ingredients and directions before it can be checked.");
    const key = keyOf(recipe);
    const running = this.#checking.get(key) ?? this.#ask(key, recipe);
    this.#checking.set(key, running);
    return running;
  }

  // Marks a finding as fine, or with no key goes back to showing them all. One
  // after another, since each reads the file it then writes.
  mark(id: string, key: string | null): Promise<string[]> {
    const marked = this.#marks.then(async () => {
      const all = await this.#fine();
      if (!all) throw new ShelfError(`${join(this.#home, "fine.json")} cannot be read, so nothing was marked. Repair or delete that file.`);
      const { [id]: before = [], ...others } = all;
      const after = key === null ? [] : [...new Set([...before, key])];
      await this.#save("fine.json", after.length > 0 ? { ...others, [id]: after } : others);
      return after;
    });
    this.#marks = marked.catch(() => undefined);
    return marked;
  }

  signIn(): Promise<void> {
    return this.#claude.signIn();
  }

  async #ask(key: string, recipe: Recipe): Promise<Check> {
    try {
      const check = await this.#claude.check(recipe);
      const known = await this.#known();
      known[key] = check;
      await this.#save("checks.json", known);
      return check;
    } finally {
      this.#checking.delete(key);
    }
  }

  // The one chosen before, or the one called Recipes. Anything else is asked,
  // and no other journal is read.
  async #journal(): Promise<{ journal: Journal | null; choices: Journal[] }> {
    const all = await this.#dayone.journals();
    const chosen = settings.safeParse(await this.#load("settings.json")).data?.journal;
    const called = all.filter(({ name }) => name.toLowerCase() === JOURNAL);
    const journal = all.find(({ id }) => id === chosen) ?? (called.length === 1 ? called[0]! : null);
    return { journal, choices: journal ? [] : all };
  }

  #known(): Promise<Record<string, Check>> {
    this.#checks ??= this.#load("checks.json").then((saved) => checks.safeParse(saved).data ?? {});
    return this.#checks;
  }

  // Null for a file that is there and makes no sense, which is never written
  // over: it may hold every mark but one.
  async #fine(): Promise<Record<string, string[]> | null> {
    try {
      return fine.parse(JSON.parse(await readFile(join(this.#home, "fine.json"), "utf8")));
    } catch (error) {
      return (error as NodeJS.ErrnoException).code === "ENOENT" ? {} : null;
    }
  }

  async #load(name: string): Promise<unknown> {
    try {
      return JSON.parse(await readFile(join(this.#home, name), "utf8"));
    } catch {
      return null;
    }
  }

  #save(name: string, value: unknown): Promise<void> {
    const text = `${JSON.stringify(value, null, 1)}\n`;
    const write = this.#writes.then(async () => {
      await mkdir(this.#home, { recursive: true });
      await replaceFile(join(this.#home, name), text);
    });
    this.#writes = write.catch(() => undefined);
    return write;
  }
}

const checkable = (recipe: Recipe) => itemsOf(recipe).length > 0 && recipe.steps.length > 0;

export const byName = (recipe: Recipe): Check => ({ by: "name", at: null, uses: findByName(recipe).map((uses) => uses.map(({ step, at, end }) => ({ step, at, end }))), unlisted: [], slips: [] });

// Filed under the words Claude read, so an edited recipe is asked about again
// and a new photo or tag is not.
function keyOf(recipe: Recipe): string {
  return createHash("sha256").update(JSON.stringify([VERSION, recipe.title, recipe.groups, recipe.steps.map(textOf), recipe.notes.map(textOf)])).digest("hex").slice(0, 32);
}
