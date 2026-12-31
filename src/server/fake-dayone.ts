import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SAMPLES } from "./sample-recipes.ts";

// Stands in for Day One's command line tool, through FIELD_RECIPES_DAYONE. It
// answers in the real tool's shapes, and takes an entry only with DAYONE_CONFIG_DIR
// set, to keep it there. fake-dayone.json in that folder says what to pretend: `signedOut`, `offline`, or other
// `journals`; `busy`, how many syncs find another one running; `queue`, what
// waits to be sent; and `brings`, new words for entries that the next sync
// brings in, which then move to `edits`. `written` holds new
// entries, and `refuses` the ids of what a sync turns down.
// `tags` holds the tags of entries whose tags were changed.

type Pretend = { signedOut?: boolean; offline?: boolean; busy?: number; journals?: { id: string; name: string }[]; queue?: { id: string; status: string }[]; brings?: Record<string, string>; edits?: Record<string, string>; written?: Written[]; refuses?: string[]; tags?: Record<string, string[]> };
type Written = { id: string; date: string; tags: string[]; photos: number; body: string };
const pretend = read();
const args = process.argv.slice(2);
const flag = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1]! : null);

if (pretend.signedOut) stop("no active session; run `dayone auth login` first");
switch (args.slice(0, 2).join(" ")) {
  case "list journals": {
    const items = pretend.journals ?? [{ id: "diary", name: "Journal" }, { id: "recipes", name: "Recipes" }];
    say({ ok: true, count: items.length, has_more: false, items });
    break;
  }
  case "list entries": {
    if (flag("--journal-id") !== "recipes") stop("only the recipes may be read");
    // Four to a page whatever is asked, so that paging is always at work.
    const from = Number(flag("--cursor") ?? 0);
    const all = [...(pretend.written ?? []), ...SAMPLES];
    const more = from + 4 < all.length;
    const items = all.slice(from, from + 4).map(({ id, date, tags, photos, body }) => ({ id, date: Date.parse(date), timeZone: "America/New_York", tags: pretend.tags?.[id] ?? tags, moments: Array.from({ length: photos }, (_, i) => ({ id: `${id}-${i}`, type: "image" })), body: pretend.edits?.[id] ?? body, richTextJSON: null }));
    say({ ok: true, count: items.length, has_more: more, next_cursor: more ? String(from + 4) : null, items });
    break;
  }
  case "sync": {
    if (pretend.busy) {
      keep({ ...pretend, busy: pretend.busy - 1 });
      say({ ok: true, locked: true, fatal_error: null, resources: [] });
      break;
    }
    const status = pretend.offline ? "error" : "success";
    // The demo pretends nothing, and leaves no file behind.
    if (!pretend.offline && (pretend.queue || pretend.brings)) keep({ ...pretend, queue: pretend.queue?.flatMap((item) => (item.status === "failed" || pretend.refuses?.includes(item.id) ? [{ ...item, status: "failed" }] : [])), brings: {}, edits: { ...pretend.edits, ...pretend.brings } });
    say({ ok: true, locked: false, fatal_error: null, resources: [{ resource: "journals", status }, { resource: "entries:diary", status }, { resource: "entries:recipes", status }, { resource: "outbox:post", status: "success" }] });
    break;
  }
  case "entry write": {
    const [id, journal] = [flag("--entry-id")!, flag("--journal-id")];
    if (journal !== "recipes" || !process.env.DAYONE_CONFIG_DIR) stop("nothing may be written there");
    const photo = flag("--attach");
    if (photo && !existsSync(photo)) stop(`no such file: ${photo}`);
    const entry: Written = { id, date: flag("--date")!, tags: args.flatMap((arg) => (arg.startsWith("--tag=") ? [arg.slice(6)] : [])), photos: photo ? 1 : 0, body: readFileSync(0, "utf8") };
    const outbox = `entry:recipes:${id}`;
    keep({ ...pretend, written: [entry, ...(pretend.written ?? []).filter((each) => each.id !== id)], queue: [...(pretend.queue ?? []), { id: outbox, status: "pending" }] });
    say({ ok: true, journal_id: journal, entry_id: id, queued: true, outbox_id: outbox, synced: false });
    break;
  }
  case "entry tag": {
    const [id, all] = [flag("--entry-id")!, [...(pretend.written ?? []), ...SAMPLES]];
    const entry = all.find((each) => each.id === id);
    if (!entry || flag("--journal-id") !== "recipes" || !process.env.DAYONE_CONFIG_DIR) stop("nothing may be written there");
    const named = (name: string) => args.flatMap((arg) => (arg.startsWith(`${name}=`) ? [arg.slice(name.length + 1)] : []));
    const before = pretend.tags?.[id] ?? entry.tags;
    const tags = [...before, ...named("--add").filter((tag) => !before.includes(tag))].filter((tag) => !named("--remove").includes(tag));
    const outbox = `entry:recipes:${id}`;
    keep({ ...pretend, tags: { ...pretend.tags, [id]: tags }, queue: [...(pretend.queue ?? []).filter((item) => item.id !== outbox), { id: outbox, status: "pending" }] });
    say({ ok: true, journal_id: "recipes", entry_id: id, tags, queued: true, outbox_id: outbox, synced: false });
    break;
  }
  case "outbox retry": {
    keep({ ...pretend, queue: pretend.queue?.map((item) => (item.id === flag("--id") ? { ...item, status: "pending" } : item)) });
    say({ ok: true, id: flag("--id"), queued: true, synced: false });
    break;
  }
  case "outbox list": {
    const items = pretend.queue ?? [];
    say({ ok: true, count: items.length, items });
    break;
  }
  default:
    stop(`unrecognized subcommand '${args.join(" ")}'`);
}

function read(): Pretend {
  try {
    return JSON.parse(readFileSync(join(process.env.DAYONE_CONFIG_DIR ?? ".", "fake-dayone.json"), "utf8")) as Pretend;
  } catch {
    return {};
  }
}

function keep(next: Pretend): void {
  writeFileSync(join(process.env.DAYONE_CONFIG_DIR ?? ".", "fake-dayone.json"), JSON.stringify(next));
}

function say(answer: unknown): void {
  process.stdout.write(`${JSON.stringify(answer)}\n`);
}

function stop(words: string): never {
  process.stderr.write(`${words}\n`);
  process.exit(1);
}
