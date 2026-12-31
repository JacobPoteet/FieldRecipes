import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SAMPLES } from "./sample-recipes.ts";

// Stands in for Day One's command line tool, through FIELD_RECIPES_DAYONE. It
// answers in the real tool's shapes and refuses to write an entry. fake-dayone.json in
// DAYONE_CONFIG_DIR says what to pretend: `signedOut`, `offline`, or other
// `journals`; `busy`, how many syncs find another one running; `queue`, what
// waits to be sent; and `brings`, new words for entries that the next sync
// brings in, which then move to `edits`.

type Pretend = { signedOut?: boolean; offline?: boolean; busy?: number; journals?: { id: string; name: string }[]; queue?: { id: string; status: string }[]; brings?: Record<string, string>; edits?: Record<string, string> };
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
    const more = from + 4 < SAMPLES.length;
    const items = SAMPLES.slice(from, from + 4).map(({ id, date, tags, photos, body }) => ({ id, date: Date.parse(date), timeZone: "America/New_York", tags, moments: Array.from({ length: photos }, (_, i) => ({ id: `${id}-${i}`, type: "image" })), body: pretend.edits?.[id] ?? body, richTextJSON: null }));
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
    if (!pretend.offline && (pretend.queue || pretend.brings)) keep({ ...pretend, queue: pretend.queue?.filter((item) => item.status === "failed"), brings: {}, edits: { ...pretend.edits, ...pretend.brings } });
    say({ ok: true, locked: false, fatal_error: null, resources: [{ resource: "journals", status }, { resource: "entries:diary", status }, { resource: "entries:recipes", status }, { resource: "outbox:post", status: "success" }] });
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
