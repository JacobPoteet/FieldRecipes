import { useDeferredValue, useRef, useState, type KeyboardEvent } from "react";
import { openIn, type Problem, type Shelf, type Shelved } from "../shared/check.ts";
import { uncheckedIn, type Round } from "./rounds.ts";
import { dayOf, finds, missingOf, nameOf, STANDINGS } from "./words.ts";

type Checking = { round: Round | null; going: boolean; halted: Problem | null; onStart: () => void; onStop: () => void; onSignIn: () => void };
type Props = { checking: Checking; shelf: Shelf | null; open: string | null; busy: "loading" | "syncing" | null; synced: number | null; onOpen: (id: string) => void; onSync: () => void };

// The inside of the cover: what book this is, and every recipe in it, the
// ones that need work first.
export function Contents({ shelf, open, busy, synced, onOpen, onSync, checking }: Props) {
  const [wanted, setWanted] = useState("");
  const search = useDeferredValue(wanted.trim());
  const list = useRef<HTMLElement>(null);
  const recipes = shelf?.recipes ?? [];
  const shown = recipes.filter((recipe) => finds(recipe, search));

  // The arrows go through the list as if it were one.
  const step = (event: KeyboardEvent) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const entries = [...(list.current?.querySelectorAll<HTMLButtonElement>("button.entry") ?? [])];
    const next = entries[entries.indexOf(document.activeElement as HTMLButtonElement) + (event.key === "ArrowDown" ? 1 : -1)];
    if (!next) return;
    event.preventDefault();
    next.focus();
    next.click();
  };

  return (
    <aside className="cover">
      <header>
        <p className="name">Field Recipes</p>
        <dl className="form">
          <div>
            <dt>Journal</dt>
            <dd>{shelf?.journal?.name}</dd>
          </div>
          <div>
            <dt>Complete</dt>
            <dd>{shelf?.journal && `${recipes.filter(({ standing }) => standing === "complete").length} of ${recipes.length}`}</dd>
          </div>
          <div>
            <dt>
              <label htmlFor="find">Find</label>
            </dt>
            <dd>
              <input id="find" type="search" value={wanted} onChange={(event) => setWanted(event.target.value)} autoComplete="off" spellCheck={false} />
            </dd>
          </div>
        </dl>
      </header>

      <nav ref={list} onKeyDown={step} aria-label="Recipes">
        {STANDINGS.map(({ standing, label }) => {
          const here = shown.filter((recipe) => recipe.standing === standing);
          return here.length === 0 ? null : (
            <section key={standing}>
              <h2>
                {label} <span>{here.length}</span>
              </h2>
              <ul>
                {here.map((recipe) => (
                  <li key={recipe.id}>
                    <button type="button" className="entry" aria-current={recipe.id === open ? "page" : undefined} onClick={() => onOpen(recipe.id)}>
                      <span className="title">{nameOf(recipe)}</span>
                      <Aside recipe={recipe} />
                      <span className="date">{dayOf(recipe, "short")}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
        {shelf?.journal && shown.length === 0 && recipes.length > 0 && <p className="none">No recipe has “{search}” in its title, tags or ingredients.</p>}
      </nav>

      <footer>
        {shelf?.journal && <Rounds unchecked={uncheckedIn(recipes).length} {...checking} />}
        <div>
          <button type="button" className="press" disabled={busy !== null || !shelf || checking.going} onClick={onSync}>
            {busy === "syncing" ? "Syncing with Day One" : "Sync with Day One"}
          </button>
          {synced && busy !== "syncing" && <p role="status">Synced at {new Date(synced).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}</p>}
        </div>
      </footer>
    </aside>
  );
}

// Every recipe Claude has not read, in one go. Gone once it has read them all.
function Rounds({ unchecked, round, going, halted, onStart, onStop, onSignIn }: Checking & { unchecked: number }) {
  if (going && round) {
    return (
      <div>
        <button type="button" className="press" onClick={onStop}>
          Stop checking
        </button>
        <p role="status">
          {round.done + round.failed} of {round.total} read
        </p>
      </div>
    );
  }
  if (halted) {
    return (
      <div>
        <button type="button" className="press" onClick={halted.fix === "claude" ? onSignIn : onStart}>
          {halted.fix === "claude" ? "Sign in to Claude" : "Try again"}
        </button>
        <p role="alert">{halted.error}</p>
      </div>
    );
  }
  if (unchecked === 0) return null;
  return (
    <div>
      <button type="button" className="press" onClick={onStart}>
        Check {unchecked === 1 ? "the last recipe" : `${unchecked} recipes`} with Claude
      </button>
      {round && round.failed > 0 && <p role="status">{round.failed} could not be read</p>}
    </div>
  );
}

// Only what the heading above it does not already say, and only what Claude
// has read: going by names alone is wrong too often to call out from here.
function Aside({ recipe }: { recipe: Shelved }) {
  const findings = recipe.check?.by === "claude" ? openIn(recipe).length : 0;
  if (findings > 0) return <span className="aside pencil">{findings} to fix</span>;
  return recipe.standing === "partial" ? <span className="aside">needs {missingOf(recipe)}</span> : null;
}
