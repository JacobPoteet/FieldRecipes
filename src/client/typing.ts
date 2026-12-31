import type { Draft } from "../shared/draft.ts";

// Keeps drafts on this PC as they are typed. What the page shows is always
// ahead of what is saved, so an answer from the server never replaces a draft
// with something still to save.

const WAIT_MS = 250;

type Options = { save: (draft: Draft) => Promise<unknown>; onSaved: (error: unknown) => void; wait?: number };

export class Typing {
  // How many saves have ended: an answer asked for before one is out of date.
  saves = 0;
  #unsaved = new Map<string, Draft>();
  #timers = new Map<string, ReturnType<typeof setTimeout>>();
  #saving = new Map<string, Promise<void>>();
  #options: Options;

  constructor(options: Options) {
    this.#options = options;
  }

  put(draft: Draft): void {
    this.#unsaved.set(draft.id, draft);
    clearTimeout(this.#timers.get(draft.id));
    this.#timers.set(draft.id, setTimeout(() => void this.flush(draft.id).catch(() => undefined), this.#options.wait ?? WAIT_MS));
  }

  // Resolves once everything typed so far is saved.
  flush(id: string): Promise<void> {
    clearTimeout(this.#timers.get(id));
    const run = (this.#saving.get(id) ?? Promise.resolve()).catch(() => undefined).then(async () => {
      const draft = this.#unsaved.get(id);
      if (!draft) return;
      try {
        await this.#options.save(draft);
      } catch (error) {
        this.#options.onSaved(error);
        throw error;
      }
      this.saves++;
      if (this.#unsaved.get(id) === draft) this.#unsaved.delete(id);
      this.#options.onSaved(null);
    });
    this.#saving.set(id, run);
    run.catch(() => undefined);
    return run;
  }

  unsaved(): Draft[] {
    return [...this.#unsaved.values()];
  }

  // The drafts the server knows, with what it does not know yet.
  over<D extends Draft>(saved: readonly D[]): (D | (Draft & { fine: string[] }))[] {
    const known = new Set(saved.map(({ id }) => id));
    const all = [...this.unsaved().filter(({ id }) => !known.has(id)).map((draft) => ({ ...draft, fine: [] })), ...saved.map((draft) => ({ ...draft, ...this.#unsaved.get(draft.id) }))];
    return all.filter(({ discarded, sent }) => discarded === null && sent === null);
  }
}
