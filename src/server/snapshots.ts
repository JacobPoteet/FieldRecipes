import { createHash, randomBytes } from "node:crypto";
import { access, mkdir, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import type { Snapshot } from "../shared/check.ts";
import type { RawEntry } from "./parse.ts";
import { replaceFile } from "./replace-file.ts";

// Copies of the whole recipes journal, as Day One held it at the time. Each
// entry is stored once under the hash of what is in it, and a snapshot lists
// the hashes, so one that changed little costs little. Nothing here is ever
// changed or removed: it is the way back.
//
//   snapshots/<id>.json          when, its name, and the hash of each entry
//   snapshots/entries/<hash>.json  an entry whole, rich text included

const saved = z.object({ at: z.number(), name: z.string().nullable(), by: z.enum(["hand", "app"]), entries: z.record(z.string(), z.string()) });
type Saved = z.infer<typeof saved>;
const raw = z.object({ id: z.string(), at: z.number(), zone: z.string().nullable(), tags: z.array(z.string()), photos: z.number(), body: z.unknown().optional(), richTextJSON: z.unknown().optional() });

export class SnapshotError extends Error {}

export class Snapshots {
  #folder: string;
  #now: () => number;
  #all: Promise<Map<string, Saved>> | null = null;
  // Taken one after another, each knowing the last.
  #taking: Promise<unknown> = Promise.resolve();

  constructor(home: string, now: () => number = Date.now) {
    this.#folder = join(home, "snapshots");
    this.#now = now;
  }

  // Newest first.
  async list(): Promise<Snapshot[]> {
    const all = [...(await this.#load())].sort(([a], [b]) => (a < b ? 1 : -1));
    return all.map(([id, { at, name, by, entries }], i) => ({ id, at, name, by, count: Object.keys(entries).length, changed: all[i + 1] ? differing(all[i + 1]![1].entries, entries) : null }));
  }

  // One taken by the app is skipped when nothing changed since the last.
  take(entries: readonly RawEntry[], { by, name = null }: { by: Saved["by"]; name?: string | null }): Promise<string | null> {
    const taken = this.#taking.then(async () => {
      const all = await this.#load();
      const last = [...all.keys()].sort().at(-1);
      const texts = new Map(entries.map((entry) => [entry.id, JSON.stringify([entry.id, entry.at, entry.zone, entry.tags, entry.photos, entry.body ?? null, entry.richTextJSON ?? null])]));
      const hashes = Object.fromEntries([...texts].map(([id, text]) => [id, createHash("sha256").update(text).digest("hex").slice(0, 40)]));
      if (by === "app" && last && differing(all.get(last)!.entries, hashes) === 0) return null;

      // The entries before the list of them, so a list never names one that
      // is not there.
      await mkdir(join(this.#folder, "entries"), { recursive: true });
      for (const entry of entries) {
        const file = this.#entry(hashes[entry.id]!);
        if (!(await exists(file))) await replaceFile(file, JSON.stringify(entry));
      }
      // Later ones sort after earlier ones, whatever the clock does.
      const at = this.#now();
      const stamp = Math.max(at, last ? Number(last.split("-")[0]) + 1 : 0);
      const id = `${String(stamp).padStart(15, "0")}-${randomBytes(2).toString("hex")}`;
      const snapshot: Saved = { at, name, by, entries: hashes };
      await replaceFile(join(this.#folder, `${id}.json`), JSON.stringify(snapshot));
      all.set(id, snapshot);
      return id;
    });
    this.#taking = taken.catch(() => undefined);
    return taken;
  }

  async entries(id: string): Promise<RawEntry[]> {
    const snapshot = (await this.#load()).get(id);
    if (!snapshot) throw new SnapshotError("That snapshot is not there.");
    return Promise.all(
      Object.values(snapshot.entries).map(async (hash) => {
        try {
          return raw.parse(JSON.parse(await readFile(this.#entry(hash), "utf8")));
        } catch {
          throw new SnapshotError("Part of that snapshot cannot be read.");
        }
      }),
    );
  }

  #entry(hash: string): string {
    return join(this.#folder, "entries", `${hash}.json`);
  }

  // One that cannot be read is passed over, and left where it is.
  #load(): Promise<Map<string, Saved>> {
    this.#all ??= (async () => {
      const files = await readdir(this.#folder).catch((error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return [];
        throw error;
      });
      const all = new Map<string, Saved>();
      for (const file of files.filter((each) => /^\d{15}-[0-9a-f]{4}\.json$/.test(each))) {
        const read = await readFile(join(this.#folder, file), "utf8").then((text) => saved.safeParse(JSON.parse(text)), () => null).catch(() => null);
        if (read?.success) all.set(file.slice(0, -5), read.data);
      }
      return all;
    })();
    this.#all.catch(() => (this.#all = null));
    return this.#all;
  }
}

const exists = (file: string) => access(file).then(() => true, () => false);

// How many entries are new, gone or not as they were.
function differing(before: Record<string, string>, after: Record<string, string>): number {
  return new Set([...Object.keys(before), ...Object.keys(after)].filter((id) => before[id] !== after[id])).size;
}
