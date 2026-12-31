// What was done here and can be taken back, newest last. Each step says how to
// undo it and how to do it again. They run one after another, and one that
// fails stays where it was, to try again.

export type Step = { label: string; undo: () => Promise<unknown>; redo: () => Promise<unknown> };
export type Steps = { undo: string | null; redo: string | null };

const MOST = 200;

export class History {
  #done: Step[] = [];
  #undone: Step[] = [];
  #running: Promise<unknown> = Promise.resolve();
  #onChange: (steps: Steps) => void;

  constructor(onChange: (steps: Steps) => void) {
    this.#onChange = onChange;
  }

  // Does it, and remembers it once it is done.
  do(step: Step): Promise<void> {
    return this.#next(async () => {
      await step.redo();
      this.#done = [...this.#done, step].slice(-MOST);
      this.#undone = [];
    });
  }

  // Remembers something that was done already, such as typing.
  did(step: Step): Promise<void> {
    return this.#next(async () => {
      this.#done = [...this.#done, step].slice(-MOST);
      this.#undone = [];
    });
  }

  undo(): Promise<void> {
    return this.#next(async () => {
      const step = this.#done.at(-1);
      if (!step) return;
      await step.undo();
      this.#done.pop();
      this.#undone.push(step);
    });
  }

  redo(): Promise<void> {
    return this.#next(async () => {
      const step = this.#undone.at(-1);
      if (!step) return;
      await step.redo();
      this.#undone.pop();
      this.#done.push(step);
    });
  }

  #next(work: () => Promise<void>): Promise<void> {
    const run = this.#running.then(work).then(() => this.#onChange({ undo: this.#done.at(-1)?.label ?? null, redo: this.#undone.at(-1)?.label ?? null }));
    this.#running = run.catch(() => undefined);
    return run;
  }
}
