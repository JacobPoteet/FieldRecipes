import { useCallback, useEffect, useRef, useState } from "react";
import type { Problem, Shelf } from "../shared/check.ts";
import { api, problemOf } from "./api.ts";
import { Contents } from "./Contents.tsx";
import { Page, type Change } from "./Page.tsx";
import { goRound, uncheckedIn, type Round } from "./rounds.ts";

const fromHash = () => decodeURIComponent(location.hash.slice(1)) || null;

// Coming back to the window sooner than this reads nothing again.
const FRESH_MS = 15_000;

export function App() {
  const [shelf, setShelf] = useState<Shelf | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState<"loading" | "syncing" | null>("loading");
  const [synced, setSynced] = useState<number | null>(null);
  const [open, setOpen] = useState(fromHash);
  const [round, setRound] = useState<Round | null>(null);
  const [halted, setHalted] = useState<Problem | null>(null);
  const [going, setGoing] = useState(false);
  const stop = useRef(false);
  const page = useRef<HTMLElement>(null);
  // When the shelf was last asked for, and how often something on it changed
  // here: an answer asked for before a change would put the old one back.
  const asked = useRef(0);
  const changes = useRef(0);

  const took = useCallback((shelf: Shelf) => {
    setShelf(shelf);
    setProblem(null);
    setBusy(null);
  }, []);
  const failed = useCallback((error: unknown) => {
    setProblem(problemOf(error));
    setBusy(null);
  }, []);
  const read = useCallback(async (ask: () => Promise<Shelf> = api.shelf): Promise<void> => {
    asked.current = Date.now();
    let before = changes.current;
    let shelf = await ask();
    while (changes.current !== before) {
      before = changes.current;
      shelf = await api.shelf();
    }
    took(shelf);
  }, [took]);

  const load = (ask?: () => Promise<Shelf>) => {
    setBusy("loading");
    read(ask).catch(failed);
  };
  const sync = () => {
    setBusy("syncing");
    read(api.sync).then(() => setSynced(Date.now()), failed);
  };

  // `busy` starts out as loading, for this.
  useEffect(() => void read().catch(failed), [read, failed]);
  useEffect(() => {
    const follow = () => setOpen(fromHash());
    // Something may have changed in Day One meanwhile. A failure here keeps
    // the page as it was; the next press of a button says what is wrong.
    const back = () => {
      if (busy === null && !going && Date.now() - asked.current > FRESH_MS) read().catch(() => undefined);
    };
    addEventListener("hashchange", follow);
    addEventListener("focus", back);
    return () => {
      removeEventListener("hashchange", follow);
      removeEventListener("focus", back);
    };
  }, [busy, going, read]);

  const turnTo = (id: string) => {
    history.replaceState(null, "", `#${encodeURIComponent(id)}`);
    setOpen(id);
    page.current?.scrollTo({ top: 0 });
  };
  const change = useCallback<Change>((id, change) => {
    changes.current++;
    setShelf((shelf) => shelf && { ...shelf, recipes: shelf.recipes.map((each) => (each.id === id ? { ...each, ...change } : each)) });
  }, []);

  const checkAll = async () => {
    stop.current = false;
    setHalted(null);
    setGoing(true);
    setHalted(await goRound(uncheckedIn(shelf?.recipes ?? []), { ask: api.check, problemOf, onCheck: (id, check) => change(id, { check }), onRound: setRound, stopped: () => stop.current }));
    setGoing(false);
  };
  const signIn = () => {
    api.signIn().then(() => setHalted(null), (error: unknown) => setHalted(problemOf(error)));
  };

  const recipe = shelf?.recipes.find(({ id }) => id === open) ?? shelf?.recipes[0] ?? null;

  return (
    <div className="book">
      <Contents shelf={shelf} open={recipe?.id ?? null} busy={busy} synced={synced} onOpen={turnTo} onSync={sync} checking={{ round, going, halted, onStart: () => void checkAll(), onStop: () => (stop.current = true), onSignIn: signIn }} />
      <main className="page" ref={page} aria-busy={busy === "loading"}>
        {problem && (
          <div className="problem" role="alert">
            <p>{problem.error}</p>
            <button type="button" className="press" disabled={busy !== null} onClick={() => load()}>
              Try again
            </button>
          </div>
        )}
        {shelf && !shelf.journal && <Choose shelf={shelf} onChoose={(id) => load(() => api.choose(id))} />}
        {shelf?.journal && !recipe && <p className="blank">The {shelf.journal.name} journal has no entries on this PC. Sync with Day One to bring them in.</p>}
        {recipe && <Page key={recipe.id} recipe={recipe} onChange={change} />}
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
