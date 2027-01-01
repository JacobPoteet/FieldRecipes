import { existsSync } from "node:fs";
import { posix, win32 } from "node:path";
import { z } from "zod";
import type { Journal } from "../shared/check.ts";
import type { Broke } from "../shared/faults.ts";
import type { RawEntry } from "./parse.ts";
import { launch, passEnv, type Env, type Ran } from "./program.ts";

// Day One's own command line tool, @dayone/cli, which holds the sign-in and
// the encryption key, so Field Recipes never sees either. Listing reads the copy on this
// PC and touches no network; only `sync` does.

// An error in words for the page. `broke` when the tool let the app down in a
// way he cannot put right, such as an answer in a new shape: those are kept and
// filed (faults.ts). No sign-in, no network and no tool are his to see to.
export class DayOneError extends Error {
  readonly broke: Broke | null;

  constructor(message: string, broke: Omit<Broke, "tool"> | null = null) {
    super(message);
    this.broke = broke && { tool: "Day One", ...broke };
  }
}

const MISSING = "Day One’s command line tool is not on this PC. Install it with npm install -g @dayone/cli, then run dayone setup.";
const SIGNED_OUT = "Day One is signed out on this PC. Run dayone setup in a terminal.";
const EMPTY = "Day One has no journals on this PC yet. Run dayone sync in a terminal.";
const UNKNOWN = "Day One’s command line tool gave an answer Field Recipes does not know. Try npm install -g @dayone/cli@latest.";

const QUICK_MS = 20_000;
// A photo is encrypted and given a thumbnail as it is saved.
const WRITE_MS = 60_000;
// The first sync brings down every journal, which can take a while.
const SYNC_MS = 10 * 60_000;
// How often to try again while another program syncs, and how long between.
const BUSY_TRIES = 20;
const BUSY_MS = 3000;
// Entries to a page of a journal's list.
const PAGE = 200;

export type Run = (args: string[], timeout?: number, input?: string) => Promise<string>;
export type NewEntry = { id: string; journal: string; at: number; zone: string; tags: string[]; body: string; photo: string | null };

const journals = z.object({ items: z.array(z.looseObject({ id: z.string(), name: z.string().nullish() })) });
// Entries go back years and through every version of the apps, so one that
// lacks something is read for the rest.
const when = z.unknown().optional().transform((value) => {
  const ms = typeof value === "number" ? value : typeof value === "string" ? (/^-?\d+(\.\d+)?$/.test(value) ? Number(value) : Date.parse(value)) : NaN;
  return Number.isFinite(ms) ? ms : 0;
});
const entry = z.looseObject({
  id: z.string(),
  date: when,
  timeZone: z.string().nullish().catch(null),
  tags: z.array(z.string()).nullish().catch(null),
  moments: z.array(z.looseObject({ type: z.string().nullish() })).nullish().catch(null),
  body: z.unknown().optional(),
  richTextJSON: z.unknown().optional(),
});
const listed = z.object({ items: z.array(entry), next_cursor: z.string().nullish(), has_more: z.boolean().nullish() });

const outbox = z.object({ items: z.array(z.looseObject({ id: z.string(), status: z.string() })) });

export class DayOne {
  #run: Run;
  #wait: number;
  #syncing: Promise<void> | null = null;

  constructor(run: Run = runner(process.env), wait = BUSY_MS) {
    this.#run = run;
    this.#wait = wait;
  }

  async journals(): Promise<Journal[]> {
    const { items } = read("list journals", journals, await this.#run(["list", "journals"]));
    const named = items.flatMap(({ id, name }) => (name?.trim() ? [{ id, name: name.trim() }] : []));
    if (named.length === 0) throw new DayOneError(EMPTY);
    return named;
  }

  // Every entry of one journal, newest first. Field Recipes never lists another.
  async entries(journal: string): Promise<RawEntry[]> {
    const all: RawEntry[] = [];
    let cursor: string | null = null;
    for (;;) {
      const args = ["list", "entries", "--journal-id", journal, "--sort", "desc", "--sort-method", "entryDate", "--limit", String(PAGE), "--fields", "id,date,timeZone,tags,moments,body,richTextJSON"];
      if (cursor) args.push("--cursor", cursor);
      const page: z.infer<typeof listed> = read("list entries", listed, await this.#run(args));
      for (const { id, date, timeZone, tags, moments, body, richTextJSON } of page.items) {
        all.push({ id, at: date, zone: timeZone ?? null, tags: tags ?? [], photos: (moments ?? []).filter(({ type }) => /photo|image/i.test(type ?? "")).length, body, richTextJSON });
      }
      if (!page.has_more || !page.next_cursor || page.next_cursor === cursor) return all;
      cursor = page.next_cursor;
    }
  }

  // Fetches what changed in Day One, and sends whatever its outbox holds. Done
  // only once this journal came through whole. A second press while one runs
  // waits for the same one.
  sync(journal: string): Promise<void> {
    this.#syncing ??= this.#sync(journal).finally(() => {
      this.#syncing = null;
    });
    return this.#syncing;
  }

  async #sync(journal: string): Promise<void> {
    for (let tries = 1; ; tries++) {
      const went = outcomeOf(await this.#run(["sync"], SYNC_MS), journal);
      if (went === "done") return;
      if (went === "offline") throw new DayOneError("Day One could not be reached.");
      if (went === "skipped") throw new DayOneError("Day One left the recipes out of that sync.", { command: "sync", trouble: "recipes left out of the sync", detail: "" });
      // Another program is syncing, and this one did nothing.
      if (tries === BUSY_TRIES) throw new DayOneError("Another program is syncing Day One. Try again soon.");
      await new Promise((resolve) => setTimeout(resolve, this.#wait));
    }
  }

  // Saves a new entry on this PC and queues it for the next sync. The words go
  // in through stdin, since every program can read another's arguments.
  async write({ id, journal, at, zone, tags, body, photo }: NewEntry): Promise<void> {
    const args = ["entry", "write", "--journal-id", journal, "--entry-id", id, "--date", new Date(at).toISOString(), "--time-zone", zone, ...tags.map((tag) => `--tag=${tag}`), "--body-stdin"];
    if (photo) args.push("--attach", photo, "--attach-type", "image");
    read("entry write", z.object({ ok: z.literal(true), entry_id: z.literal(id) }), await this.#run(args, WRITE_MS, body));
  }

  // Changes an entry's tags and nothing else about it. Unlike changing its
  // words, this is safe in 0.23.1.
  async tag(journal: string, id: string, add: readonly string[], remove: readonly string[]): Promise<void> {
    const args = ["entry", "tag", "--entry-id", id, "--journal-id", journal, ...add.map((tag) => `--add=${tag}`), ...remove.map((tag) => `--remove=${tag}`)];
    read("entry tag", z.object({ ok: z.literal(true) }), await this.#run(args));
  }

  // Puts what Day One turned down back in line for the next sync.
  async retry(journal: string): Promise<void> {
    const { items } = read("outbox list", outbox, await this.#run(["outbox", "list"]));
    for (const { id, status } of items) if (status === "failed" && id.split(":")[1] === journal) await this.#run(["outbox", "retry", "--id", id]);
  }

  // Entries of a journal changed on this PC that Day One does not have yet. An
  // entry's photos queue apart from its words, under ids that name it too.
  async queued(journal: string): Promise<{ waiting: string[]; refused: string[] }> {
    const { items } = read("outbox list", outbox, await this.#run(["outbox", "list"]));
    const ours = items.flatMap(({ id, status }) => {
      const [, of, entry] = id.split(":");
      return of === journal && entry ? [{ entry, refused: status === "failed" }] : [];
    });
    const refused = [...new Set(ours.filter((each) => each.refused).map(({ entry }) => entry))];
    return { refused, waiting: [...new Set(ours.map(({ entry }) => entry))].filter((entry) => !refused.includes(entry)) };
  }
}

// A sync says `ok` with no network at all (DayOne-Cli issue 93), and when
// another holds the lock and it did nothing. So this looks at the one part that
// matters, the journal's own entries.
const synced = z.object({ locked: z.boolean().nullish(), resources: z.array(z.looseObject({ resource: z.string(), status: z.string() })) });
export function outcomeOf(answer: string, journal: string): "done" | "busy" | "offline" | "skipped" {
  const { locked, resources } = read("sync", synced, answer);
  if (locked) return "busy";
  const fetched = resources.filter(({ resource }) => !resource.startsWith("outbox"));
  if (fetched.every(({ status }) => status === "error")) return "offline";
  return fetched.some(({ resource, status }) => resource === `entries:${journal}` && status === "success") ? "done" : "skipped";
}

function read<T>(command: string, shape: z.ZodType<T>, text: string): T {
  let answer: unknown;
  try {
    answer = JSON.parse(text);
  } catch {
    throw new DayOneError(UNKNOWN, { command, trouble: "unknown answer", detail: "The answer is not JSON" });
  }
  const read = shape.safeParse(answer);
  if (read.success) return read.data;
  // Where it differs, and nothing of what it said.
  throw new DayOneError(UNKNOWN, { command, trouble: "unknown answer", detail: read.error.issues.slice(0, 5).map(({ path, message }) => `${path.join(".")}: ${message}`).join("; ") });
}

// Where the program is: FIELD_RECIPES_DAYONE, or on the PATH. npm puts a script there on
// Windows, which cannot run without a shell, so the real program is looked up
// in the package behind it. npm's folder is tried even when the PATH lacks it,
// as it does for an app that started before the install.
export function findDayOne(env: Env, platform: string = process.platform, exists: (path: string) => boolean = existsSync): string | null {
  if (env.FIELD_RECIPES_DAYONE) return env.FIELD_RECIPES_DAYONE;
  const windows = platform === "win32";
  const { join, delimiter } = windows ? win32 : posix;
  const folders = (env.PATH ?? env.Path ?? "").split(delimiter).filter(Boolean);
  if (!windows) return folders.map((folder) => join(folder, "dayone")).find(exists) ?? null;
  if (env.APPDATA) folders.push(join(env.APPDATA, "npm"));
  const inside = ["dayone.exe", "node_modules/@dayone/cli/node_modules/@dayone/cli-win32-x64/dayone.exe", "node_modules/@dayone/cli-win32-x64/dayone.exe"];
  return folders.flatMap((folder) => inside.map((path) => join(folder, path))).find(exists) ?? null;
}

export function runner(env: Env): Run {
  return async (args, timeout = QUICK_MS, input) => {
    const program = findDayOne(env);
    if (!program) throw new DayOneError(MISSING);
    const { error, stdout, stderr } = await launch(program, args, { ...passEnv(env, /^(dayone_.*|do_not_track)$/i), DAYONE_NO_UPDATE_NOTIFIER: "1" }, { timeout, input });
    if (error) throw errorFor(args.slice(0, args[0] === "sync" ? 1 : 2).join(" "), error, stderr);
    return stdout;
  };
}

function errorFor(command: string, error: NonNullable<Ran["error"]>, stderr: string): DayOneError {
  if (error.code === "ENOENT") return new DayOneError(MISSING);
  if (error.killed) return new DayOneError("Day One’s command line tool took too long to answer.", { command, trouble: "no answer in time", detail: "" });
  if (/auth login|not (signed|logged) in|unauthori[sz]ed/i.test(stderr)) return new DayOneError(SIGNED_OUT);
  const last = stderr.trim().split("\n").at(-1)?.trim().slice(0, 200);
  return new DayOneError(last ? `Day One said: ${last}` : "Day One’s command line tool stopped without a word.", { command, trouble: "unexpected error", detail: last || `Exit code ${String(error.code)}` });
}
