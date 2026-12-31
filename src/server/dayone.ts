import { existsSync } from "node:fs";
import { posix, win32 } from "node:path";
import { z } from "zod";
import type { Journal } from "../shared/check.ts";
import type { RawEntry } from "./parse.ts";
import { launch, passEnv, type Env, type Ran } from "./program.ts";

// Day One's own command line tool, @dayone/cli, which holds the sign-in and
// the encryption key, so Field Recipes never sees either. Listing reads the copy on this
// PC and touches no network; only `sync` does.

// An error in words for the page.
export class DayOneError extends Error {}

const MISSING = "Day One’s command line tool is not on this PC. Install it with npm install -g @dayone/cli, then run dayone setup.";
const SIGNED_OUT = "Day One is signed out on this PC. Run dayone setup in a terminal.";
const EMPTY = "Day One has no journals on this PC yet. Run dayone sync in a terminal.";
const UNKNOWN = "Day One’s command line tool gave an answer Field Recipes does not know. Try npm install -g @dayone/cli@latest.";

const QUICK_MS = 20_000;
// The first sync brings down every journal, which can take a while.
const SYNC_MS = 10 * 60_000;
// Entries to a page of a journal's list.
const PAGE = 200;

export type Run = (args: string[], timeout?: number) => Promise<string>;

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

export class DayOne {
  #run: Run;
  #syncing: Promise<void> | null = null;

  constructor(run: Run = runner(process.env)) {
    this.#run = run;
  }

  async journals(): Promise<Journal[]> {
    const { items } = read(journals, await this.#run(["list", "journals"]));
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
      const page: z.infer<typeof listed> = read(listed, await this.#run(args));
      for (const { id, date, timeZone, tags, moments, body, richTextJSON } of page.items) {
        all.push({ id, at: date, zone: timeZone ?? null, tags: tags ?? [], photos: (moments ?? []).filter(({ type }) => /photo|image/i.test(type ?? "")).length, body, richTextJSON });
      }
      if (!page.has_more || !page.next_cursor || page.next_cursor === cursor) return all;
      cursor = page.next_cursor;
    }
  }

  // Fetches what changed in Day One, and sends whatever its outbox holds. A
  // second press while one runs waits for the same one.
  sync(): Promise<void> {
    this.#syncing ??= this.#run(["sync"], SYNC_MS)
      .then((answer) => {
        if (reachedNothing(answer)) throw new DayOneError("Day One could not be reached. Check this PC’s connection and sync again.");
      })
      .finally(() => {
        this.#syncing = null;
      });
    return this.#syncing;
  }
}

// A sync says it went well with no network at all (DayOne-Cli issue 93), so
// this looks at the parts: every one but the outbox failed.
const synced = z.object({ resources: z.array(z.looseObject({ resource: z.string(), status: z.string() })).nullish() });
export function reachedNothing(answer: string): boolean {
  try {
    const { resources } = synced.parse(JSON.parse(answer));
    const fetched = (resources ?? []).filter(({ resource }) => !resource.startsWith("outbox"));
    return fetched.length > 0 && fetched.every(({ status }) => status === "error");
  } catch {
    return false;
  }
}

function read<T>(shape: z.ZodType<T>, text: string): T {
  try {
    return shape.parse(JSON.parse(text));
  } catch {
    throw new DayOneError(UNKNOWN);
  }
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
  return async (args, timeout = QUICK_MS) => {
    const program = findDayOne(env);
    if (!program) throw new DayOneError(MISSING);
    const { error, stdout, stderr } = await launch(program, args, { ...passEnv(env, /^(dayone_.*|do_not_track)$/i), DAYONE_NO_UPDATE_NOTIFIER: "1" }, { timeout });
    if (error) throw new DayOneError(wordsFor(error, stderr));
    return stdout;
  };
}

function wordsFor(error: NonNullable<Ran["error"]>, stderr: string): string {
  if (error.code === "ENOENT") return MISSING;
  if (error.killed) return "Day One’s command line tool took too long to answer.";
  if (/auth login|not (signed|logged) in|unauthori[sz]ed/i.test(stderr)) return SIGNED_OUT;
  const last = stderr.trim().split("\n").at(-1)?.trim().slice(0, 200);
  return last ? `Day One said: ${last}` : "Day One’s command line tool stopped without a word.";
}
