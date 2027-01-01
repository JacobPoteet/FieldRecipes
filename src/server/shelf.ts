import { createHash } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import type { Check, Journal, Shelf, Shelved, Snapshot, Sync, Tagged } from "../shared/check.ts";
import { diffRecipes, type RecipeDiff } from "../shared/diff.ts";
import { bodyOf, DRAFT_ID, recipeOfDraft, type Answered, type Draft, type Fields } from "../shared/draft.ts";
import { byName } from "../shared/match.ts";
import { itemsOf, textOf, type Recipe } from "../shared/recipe.ts";
import { settings, type Settings, type SettingsChange } from "../shared/settings.ts";
import type { Tidied } from "../shared/tidy.ts";
import { Claude, VERSION } from "./claude.ts";
import { DayOne } from "./dayone.ts";
import { Drafts } from "./drafts.ts";
import { recipeOf, type RawEntry } from "./parse.ts";
import { replaceFile } from "./replace-file.ts";
import { Scribe } from "./scribe.ts";
import { Snapshots } from "./snapshots.ts";

// The recipes and what is known of each. Day One holds the recipes; the only
// things kept here, in `home`, are the settings (settings.json), when they last
// synced (synced.json), what Claude found (checks.json), which it can always
// find again, and three that nobody can: the findings marked as fine
// (fine.json), the snapshots, and the drafts.

const JOURNAL = "recipes";

const synced = z.object({ journal: z.string(), at: z.number() });
const use = z.object({ step: z.number(), at: z.number(), end: z.number() });
const slip = z.object({ part: z.enum(["title", "item", "step", "note"]), place: z.number(), at: z.number(), end: z.number(), fix: z.string() });
const checks = z.record(z.string(), z.object({ by: z.literal("claude"), at: z.number(), uses: z.array(z.array(use)), unlisted: z.array(use.extend({ name: z.string() })), slips: z.array(slip) }));
const fine = z.record(z.string(), z.array(z.string()));

export class ShelfError extends Error {}

// `onFault` hears of an error the page is not told of.
type Options = { home: string; dayone?: DayOne; claude?: Claude; onFault?: (kind: "snapshot" | "tool", error: unknown) => void };

export class Shelves {
  #home: string;
  #onFault: NonNullable<Options["onFault"]>;
  #dayone: DayOne;
  #claude: Claude;
  #snapshots: Snapshots;
  #drafts: Drafts;
  #scribe: Scribe;
  #tagging: Promise<unknown> = Promise.resolve();
  #sending = new Map<string, Promise<unknown>>();
  #checks: Promise<Record<string, Check>> | null = null;
  // Writes run one after another, each with everything known by then.
  #writes: Promise<void> = Promise.resolve();
  #marks: Promise<unknown> = Promise.resolve();
  // Checks under way, so a second press waits for the first.
  #checking = new Map<string, Promise<Check>>();

  constructor({ home, dayone = new DayOne(), claude = new Claude(), onFault = () => undefined }: Options) {
    this.#onFault = onFault;
    this.#home = home;
    this.#dayone = dayone;
    this.#claude = claude;
    this.#snapshots = new Snapshots(home);
    this.#drafts = new Drafts(home);
    this.#scribe = new Scribe(claude);
  }

  // Read afresh from Day One's copy on this PC each time, so nothing here goes
  // stale. What changed since the last snapshot goes into a new one.
  async shelf(news: string[] = []): Promise<Shelf> {
    const chosen = await this.settings();
    const { journal, choices } = await this.#journal(chosen);
    if (!journal) return { settings: chosen, sync: { at: null, waiting: [], refused: [], known: false }, news, journal, choices, recipes: [], drafts: (await this.#drafts.list()).map((draft) => ({ ...draft, fine: [] })) };
    const entries = await this.#dayone.entries(journal.id);
    // The recipes still show when a snapshot cannot be written.
    await this.#snapshots.take(entries, { by: "app" }).catch((error: unknown) => {
      console.error("snapshot", error);
      this.#onFault("snapshot", error);
    });
    const [sync, known, fine] = [await this.#sync(journal.id), await this.#known(), (await this.#fine()) ?? {}];
    const recipes = entries.map((entry) => recipeOf(entry, chosen.extras));
    const there = new Set(entries.map(({ id }) => id));
    return {
      drafts: (await this.#drafts.list()).filter(({ id }) => !there.has(id)).map((draft) => ({ ...draft, fine: fine[draft.id] ?? [] })),
      settings: chosen,
      sync,
      news,
      journal,
      choices,
      recipes: recipes.map((recipe): Shelved => ({ ...recipe, check: checkable(recipe) ? (known[keyOf(recipe)] ?? byName(recipe)) : null, fine: fine[recipe.id] ?? [] })),
    };
  }

  async sync(): Promise<Shelf> {
    const { journal } = await this.#journal(await this.settings());
    if (!journal) throw new ShelfError("Choose the recipes journal first.");
    // Reading first keeps a snapshot of how things were.
    const before = await this.#entriesNow(journal.id);
    await this.#dayone.retry(journal.id);
    await this.#dayone.sync(journal.id);
    await this.#save("synced.json", { journal: journal.id, at: Date.now() });
    const was = new Map(before.map((entry) => [entry.id, recipeOf(entry)]));
    const news = (await this.#dayone.entries(journal.id)).filter((entry) => diffRecipes(was.get(entry.id), recipeOf(entry))).map(({ id }) => id);
    return this.shelf(news);
  }

  async #entriesNow(journal: string): Promise<RawEntry[]> {
    const entries = await this.#dayone.entries(journal);
    await this.#snapshots.take(entries, { by: "app" });
    return entries;
  }

  async #sync(journal: string): Promise<Sync> {
    const last = synced.safeParse(await this.#load("synced.json")).data;
    const at = last?.journal === journal ? last.at : null;
    try {
      return { at, ...(await this.#dayone.queued(journal)), known: true };
    } catch (error) {
      this.#onFault("tool", error);
      return { at, waiting: [], refused: [], known: false };
    }
  }

  async settings(): Promise<Settings> {
    return settings.parse((await this.#load("settings.json")) ?? {});
  }

  // One after another, since each reads the file it then writes.
  set(change: SettingsChange): Promise<Settings> {
    const changed = this.#marks.then(async () => {
      if (change.journal && !(await this.#dayone.journals()).some(({ id }) => id === change.journal)) throw new ShelfError("Day One no longer has that journal.");
      const next = { ...(await this.settings()), ...change };
      await this.#save("settings.json", next);
      return next;
    });
    this.#marks = changed.catch(() => undefined);
    return changed;
  }

  journals(): Promise<Journal[]> {
    return this.#dayone.journals();
  }

  snapshots(): Promise<Snapshot[]> {
    return this.#snapshots.list();
  }

  async snap(name: string | null): Promise<Snapshot[]> {
    const { journal } = await this.#journal(await this.settings());
    if (!journal) throw new ShelfError("Choose the recipes journal first.");
    await this.#snapshots.take(await this.#dayone.entries(journal.id), { by: "hand", name });
    return this.#snapshots.list();
  }

  async compare(from: string, to: string): Promise<RecipeDiff[]> {
    const [before, after] = await Promise.all([this.#snapshots.entries(from), this.#snapshots.entries(to)]);
    const [was, is] = [before, after].map((entries) => new Map(entries.map((entry) => [entry.id, recipeOf(entry)]))) as [Map<string, Recipe>, Map<string, Recipe>];
    return [...new Set([...is.keys(), ...was.keys()])].flatMap((id) => diffRecipes(was.get(id), is.get(id)) ?? []);
  }

  async check(id: string): Promise<Check> {
    const { journal } = await this.#journal(await this.settings());
    const draft = DRAFT_ID.test(id) ? await this.#drafts.get(id) : null;
    const entry = journal && (!draft || draft.sent) ? (await this.#dayone.entries(journal.id)).find((each) => each.id === id) : null;
    if (!entry && !draft) throw new ShelfError("That recipe is no longer in Day One.");
    const recipe = entry ? recipeOf(entry) : recipeOfDraft(draft!);
    if (!checkable(recipe)) throw new ShelfError("A recipe needs ingredients and directions before it can be checked.");
    const key = keyOf(recipe);
    const running = this.#checking.get(key) ?? this.#ask(key, recipe);
    this.#checking.set(key, running);
    return running;
  }

  // The findings of a recipe that are fine as they are. One after another,
  // since each reads the file it then writes.
  mark(id: string, keys: string[]): Promise<string[]> {
    const marked = this.#marks.then(async () => {
      const all = await this.#fine();
      if (!all) throw new ShelfError(`${join(this.#home, "fine.json")} cannot be read, so nothing was marked. Repair or delete that file.`);
      const { [id]: _, ...others } = all;
      const after = [...new Set(keys)];
      await this.#save("fine.json", after.length > 0 ? { ...others, [id]: after } : others);
      return after;
    });
    this.#marks = marked.catch(() => undefined);
    return marked;
  }

  // The tags of a recipe in Day One, all of them. One after another, since each
  // starts from what the last one left.
  tag(id: string, tags: string[]): Promise<Tagged> {
    const tagged = this.#tagging.then(async () => {
      const { journal } = await this.#journal(await this.settings());
      const entry = journal && (await this.#dayone.entries(journal.id)).find((each) => each.id === id);
      if (!entry) throw new ShelfError("That recipe is no longer in Day One.");
      const [add, remove] = [tags.filter((tag) => !entry.tags.includes(tag)), entry.tags.filter((tag) => !tags.includes(tag))];
      if (add.length + remove.length > 0) await this.#dayone.tag(journal.id, id, add, remove);
      return { tags: [...entry.tags.filter((tag) => tags.includes(tag)), ...add], sync: await this.#sync(journal.id) };
    });
    this.#tagging = tagged.catch(() => undefined);
    return tagged;
  }

  putDraft(draft: Draft): Promise<Draft> {
    return this.#drafts.put(draft);
  }

  addPhoto(id: string, type: string, bytes: Uint8Array): Promise<string> {
    return this.#drafts.photo(id, type, bytes);
  }

  photoAt(name: string): string {
    return this.#drafts.file(name);
  }

  // Makes a draft an entry of the journal on this PC, waiting for the next
  // sync. Pressing it twice, or stopping halfway, still makes one: the entry
  // has the draft's own id, and is only written when it is not there.
  send(id: string): Promise<Shelf> {
    const sent = (this.#sending.get(id) ?? Promise.resolve()).then(async () => {
      const [draft, { journal }] = [await this.#drafts.get(id), await this.#journal(await this.settings())];
      if (!draft || !journal) throw new ShelfError(draft ? "Choose the recipes journal first." : "There is no such draft.");
      if (draft.of) throw new ShelfError("Day One’s tool cannot change an entry yet. This one waits here.");
      const recipe = recipeOfDraft(draft);
      if (!recipe.title) throw new ShelfError("Give the recipe a title first.");
      const there = (await this.#dayone.entries(journal.id)).some((entry) => entry.id === id);
      const at = Date.now();
      if (!there) {
        if (draft.sent) throw new ShelfError("That recipe was sent before, and has been deleted from Day One since.");
        await this.#dayone.write({ id, journal: journal.id, at, zone: Intl.DateTimeFormat().resolvedOptions().timeZone, tags: draft.tags, body: bodyOf(draft), photo: draft.photo && this.#drafts.file(draft.photo) });
      }
      if (!draft.sent) await this.#drafts.sent(id, at);
    });
    this.#sending.set(id, sent.catch(() => undefined));
    return sent.then(() => this.shelf());
  }

  sort(filed: Fields, rough: string): Promise<Fields> {
    return this.#scribe.sort(filed, rough);
  }

  ask(fields: Fields, talk: Answered[]): Promise<string[]> {
    return this.#scribe.ask(fields, talk);
  }

  answer(fields: Fields, talk: Answered[]): Promise<Fields> {
    return this.#scribe.answer(fields, talk);
  }

  tidy(fields: Fields): Promise<Tidied> {
    return this.#scribe.tidy(fields);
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
  async #journal({ journal: chosen }: Settings): Promise<{ journal: Journal | null; choices: Journal[] }> {
    const all = await this.#dayone.journals();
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

// Filed under the words Claude read, so an edited recipe is asked about again
// and a new photo, tag or list of extras is not.
function keyOf(recipe: Recipe): string {
  return createHash("sha256").update(JSON.stringify([VERSION, recipe.title, recipe.groups.map(({ name, items }) => ({ name, items })), recipe.steps.map(textOf), recipe.notes.map(textOf)])).digest("hex").slice(0, 32);
}
