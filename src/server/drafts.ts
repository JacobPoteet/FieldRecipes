import { randomBytes } from "node:crypto";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { draft as shape, DRAFT_ID, type Draft } from "../shared/draft.ts";
import { replaceFile } from "./replace-file.ts";

// Recipes being written, a file for each in `drafts/` with its photo beside
// it. Nothing here is ever deleted: one that was sent or thrown away only says
// so, and a photo that was replaced stays for the undo.

const KINDS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png" };
export const PHOTO_MOST = 40 * 1024 * 1024;

export class DraftError extends Error {}

export class Drafts {
  #folder: string;
  // Writes to one draft go in the order they came.
  #writes = new Map<string, Promise<unknown>>();

  constructor(home: string) {
    this.#folder = join(home, "drafts");
  }

  // The ones still being written, the last one touched first. A file that
  // cannot be read is passed over and left alone.
  async list(): Promise<Draft[]> {
    const files = await readdir(this.#folder).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return [];
      throw error;
    });
    const all = await Promise.all(files.filter((file) => DRAFT_ID.test(file.replace(/\.json$/, "")) && file.endsWith(".json")).map((file) => this.get(file.slice(0, -5)).catch(() => null)));
    return all.filter((each) => each !== null && each.sent === null && each.discarded === null).map((each) => each!).sort((a, b) => b.edited - a.edited);
  }

  // Null for one that was never saved.
  async get(id: string): Promise<Draft | null> {
    try {
      return shape.parse(JSON.parse(await readFile(this.#file(id), "utf8")));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw new DraftError("That draft’s file cannot be read, so it was left alone.");
    }
  }

  // What the page has is the draft, except for whether it was sent.
  put(draft: Draft): Promise<Draft> {
    return this.#next(draft.id, async () => {
      const saved = await this.get(draft.id);
      if (saved?.sent) throw new DraftError("That recipe is in Day One already.");
      return this.#write({ ...draft, sent: null });
    });
  }

  sent(id: string, at: number): Promise<Draft> {
    return this.#next(id, async () => this.#write({ ...(await this.get(id))!, sent: at }));
  }

  // Beside the draft under a name of its own. The draft then names it.
  async photo(id: string, type: string, bytes: Uint8Array): Promise<string> {
    const kind = KINDS[type];
    if (!kind || !DRAFT_ID.test(id)) throw new DraftError("A photo has to be a JPEG or a PNG.");
    if (bytes.length > PHOTO_MOST) throw new DraftError("That photo is too large.");
    const name = `${id}-${randomBytes(4).toString("hex")}.${kind}`;
    await mkdir(this.#folder, { recursive: true });
    await writeFile(join(this.#folder, name), bytes);
    return name;
  }

  // Where a photo is, by a name that can only be one of these.
  file(name: string): string {
    if (!/^[0-9A-F]{32}-[0-9a-f]{8}\.(jpg|png)$/.test(name)) throw new DraftError("There is no such photo.");
    return join(this.#folder, name);
  }

  #file(id: string): string {
    if (!DRAFT_ID.test(id)) throw new DraftError("There is no such draft.");
    return join(this.#folder, `${id}.json`);
  }

  async #write(draft: Draft): Promise<Draft> {
    await mkdir(this.#folder, { recursive: true });
    await replaceFile(this.#file(draft.id), `${JSON.stringify(draft, null, 1)}\n`);
    return draft;
  }

  #next<T>(id: string, work: () => Promise<T>): Promise<T> {
    const run = (this.#writes.get(id) ?? Promise.resolve()).then(work);
    this.#writes.set(id, run.catch(() => undefined));
    return run;
  }
}
