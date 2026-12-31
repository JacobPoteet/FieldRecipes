import { useCallback, useEffect, useRef, useState } from "react";
import type { Check, Problem, Shelf } from "../shared/check.ts";
import { api, problemOf } from "./api.ts";
import { Contents } from "./Contents.tsx";
import { Page } from "./Page.tsx";

const fromHash = () => decodeURIComponent(location.hash.slice(1)) || null;

export function App() {
  const [shelf, setShelf] = useState<Shelf | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState<"loading" | "syncing" | null>("loading");
  const [synced, setSynced] = useState<number | null>(null);
  const [open, setOpen] = useState(fromHash);
  const page = useRef<HTMLElement>(null);

  const took = useCallback((shelf: Shelf) => {
    setShelf(shelf);
    setProblem(null);
    setBusy(null);
  }, []);
  const failed = useCallback((error: unknown) => {
    setProblem(problemOf(error));
    setBusy(null);
  }, []);

  const load = (ask: () => Promise<Shelf>) => {
    setBusy("loading");
    ask().then(took, failed);
  };
  const sync = () => {
    setBusy("syncing");
    api.sync().then((shelf) => {
      took(shelf);
      setSynced(Date.now());
    }, failed);
  };

  // `busy` starts out as loading, for this.
  useEffect(() => void api.shelf().then(took, failed), [took, failed]);
  useEffect(() => {
    const follow = () => setOpen(fromHash());
    addEventListener("hashchange", follow);
    return () => removeEventListener("hashchange", follow);
  }, []);

  const turnTo = (id: string) => {
    history.replaceState(null, "", `#${encodeURIComponent(id)}`);
    setOpen(id);
    page.current?.scrollTo({ top: 0 });
  };
  const checked = useCallback((id: string, check: Check) => setShelf((shelf) => shelf && { ...shelf, recipes: shelf.recipes.map((each) => (each.id === id ? { ...each, check } : each)) }), []);

  const recipe = shelf?.recipes.find(({ id }) => id === open) ?? shelf?.recipes[0] ?? null;

  return (
    <div className="book">
      <Contents shelf={shelf} open={recipe?.id ?? null} busy={busy} synced={synced} onOpen={turnTo} onSync={sync} />
      <main className="page" ref={page} aria-busy={busy === "loading"}>
        {problem && (
          <div className="problem" role="alert">
            <p>{problem.error}</p>
            <button type="button" className="press" disabled={busy !== null} onClick={() => load(api.shelf)}>
              Try again
            </button>
          </div>
        )}
        {shelf && !shelf.journal && <Choose shelf={shelf} onChoose={(id) => load(() => api.choose(id))} />}
        {shelf?.journal && !recipe && <p className="blank">The {shelf.journal.name} journal has no entries on this PC. Sync with Day One to bring them in.</p>}
        {recipe && <Page key={recipe.id} recipe={recipe} onChecked={checked} />}
        {!shelf && busy && <p className="blank">Reading your recipes from Day One.</p>}
      </main>
    </div>
  );
}

function Choose({ shelf, onChoose }: { shelf: Shelf; onChoose: (id: string) => void }) {
  return (
    <section className="choose">
      <h1>Which journal holds your recipes?</h1>
      <p>None is called Recipes. Field Recipes reads only the one you pick.</p>
      <ul>
        {shelf.choices.map(({ id, name }) => (
          <li key={id}>
            <button type="button" className="press" onClick={() => onChoose(id)}>
              {name}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
