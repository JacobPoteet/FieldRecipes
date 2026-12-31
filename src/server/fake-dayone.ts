import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SAMPLES } from "./sample-recipes.ts";

// Stands in for Day One's command line tool, through FIELD_RECIPES_DAYONE. It
// answers in the real tool's shapes and never writes. fake-dayone.json in
// DAYONE_CONFIG_DIR says what to pretend: `signedOut`, `offline`, or other
// `journals`.

type Pretend = { signedOut?: boolean; offline?: boolean; journals?: { id: string; name: string }[] };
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
    const items = SAMPLES.slice(from, from + 4).map(({ id, date, tags, photos, body }) => ({ id, date: Date.parse(date), timeZone: "America/New_York", tags, moments: Array.from({ length: photos }, (_, i) => ({ id: `${id}-${i}`, type: "image" })), body, richTextJSON: null }));
    say({ ok: true, count: items.length, has_more: more, next_cursor: more ? String(from + 4) : null, items });
    break;
  }
  case "sync": {
    const status = pretend.offline ? "error" : "success";
    say({ ok: true, locked: false, fatal_error: null, resources: [{ resource: "journals", status }, { resource: "entries", status }, { resource: "outbox:post", status: "success" }] });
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

function say(answer: unknown): void {
  process.stdout.write(`${JSON.stringify(answer)}\n`);
}

function stop(words: string): never {
  process.stderr.write(`${words}\n`);
  process.exit(1);
}
