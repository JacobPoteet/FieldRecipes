import { useDeferredValue, useRef, useState, type KeyboardEvent } from "react";
import { openIn, type Problem, type Shelf, type Shelved } from "../shared/check.ts";
import { recipeOfDraft } from "../shared/draft.ts";
import { SORTS, type SettingsChange } from "../shared/settings.ts";
import { nameOfTag, sourceOf, tagsIn } from "../shared/tags.ts";
import { Icon } from "./icons.tsx";
import { uncheckedIn, type Round } from "./rounds.ts";
import { SyncMark, type Syncing } from "./SyncMark.tsx";
import type { Steps } from "./undo.ts";
import { capital, dayOf, finds, missingOf, nameOf, NO_SOURCE, sectionsOf } from "./words.ts";

type Checking = { round: Round | null; going: boolean; halted: Problem | null; onStart: () => void; onStop: () => void; onSignIn: () => void };
type Undoing = { steps: Steps; onUndo: () => void; onRedo: () => void };
type Props = { shelf: Shelf | null; open: string | null; news: ReadonlySet<string>; checking: Checking; syncing: Syncing; undoing: Undoing; onNew: (() => void) | null; onOpen: (to: string) => void; onSort: (change: SettingsChange) => void };

// The inside of the cover: every recipe in the book, and how the book stands.
export function Contents({ shelf, open, news, checking, syncing, undoing, onNew, onOpen, onSort }: Props) {
  const [wanted, setWanted] = useState("");
  const [tag, setTag] = useState<string | null>(null);
  const search = useDeferredValue(wanted.trim());
  const list = useRef<HTMLElement>(null);
  const recipes = shelf?.recipes ?? [];
  const order = shelf?.settings ?? { sort: "status" as const, reversed: false, sources: [] };
  const { sort, reversed, sources } = order;
  const tags = tagsIn(recipes);
  // A tag that no recipe has any more filters nothing.
  const wants = tag !== null && tags.some((each) => each.tag === tag) ? tag : null;
  const sections = sectionsOf(recipes.filter((recipe) => finds(recipe, search) && (wants === null || recipe.tags.includes(wants))), order);
  const unsorted = recipes.filter((recipe) => sourceOf(recipe.tags, sources) === null).length;

  const drafts = (shelf?.drafts ?? []).filter((draft) => finds(recipeOfDraft(draft), search));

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
        <div className="top">
          <p className="name">Field Recipes</p>
          <button type="button" className="press new-recipe" disabled={!onNew} onClick={() => onNew?.()}>
            <Icon name="plus" />
            New
          </button>
        </div>
        <dl className="form">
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
          <div>
            <dt>
              <label htmlFor="tag">Tag</label>
            </dt>
            <dd>
              <select id="tag" value={wants ?? ""} onChange={(event) => setTag(event.target.value || null)}>
                <option value="">All</option>
                {tags.map(({ tag, count }) => (
                  <option key={tag} value={tag}>
                    {nameOfTag(tag)} ({count})
                  </option>
                ))}
              </select>
            </dd>
          </div>
        </dl>
        <div className="sort" role="group" aria-label="Sort by">
          {SORTS.map((each) => (
            <button key={each} type="button" disabled={!shelf} aria-pressed={each === sort} aria-label={each === sort ? `${capital(each)}, turn round` : capital(each)} onClick={() => onSort(each === sort ? { reversed: !reversed } : { sort: each, reversed: false })}>
              {capital(each)}
              {each === sort && <Icon name={reversed ? "up" : "down"} />}
            </button>
          ))}
        </div>
      </header>

      <nav ref={list} onKeyDown={step} aria-label="Recipes">
        {[
          { label: "Drafts", drafts: drafts.filter(({ ready }) => !ready) },
          { label: "Waiting for Day One’s fix", drafts: drafts.filter(({ ready }) => ready) },
        ].map(
          ({ label, drafts }) =>
            drafts.length > 0 && (
              <section key={label}>
                <h2>
                  {label} <span>{drafts.length}</span>
                </h2>
                <ul>
                  {drafts.map((draft) => (
                    <li key={draft.id}>
                      <button type="button" className="entry" data-to={draft.id} aria-current={draft.id === open ? "page" : undefined} onClick={() => onOpen(draft.id)}>
                        <span className="title">{draft.title.trim() || "New recipe"}</span>
                        <Parts missing={recipeOfDraft(draft).missing} />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ),
        )}
        {sections.map(({ label, recipes }) => (
          <section key={label}>
            {label && (
              <h2>
                {label}
                {label === NO_SOURCE && sort === "source" && (
                  <button type="button" onClick={() => onOpen("/sources")}>
                    sort them
                  </button>
                )}
                <span>{recipes.length}</span>
              </h2>
            )}
            <ul>
              {recipes.map((recipe) => (
                <li key={recipe.id}>
                  <button type="button" className="entry" data-to={recipe.id} aria-current={recipe.id === open ? "page" : undefined} onClick={() => onOpen(recipe.id)}>
                    {news.has(recipe.id) && <span className="new" role="img" aria-label="Changed by the last sync" title="Changed by the last sync" />}
                    <span className="title">{nameOf(recipe)}</span>
                    <Aside recipe={recipe} waiting={shelf!.sync.waiting.includes(recipe.id)} refused={shelf!.sync.refused.includes(recipe.id)} />
                    <span className="date">{dayOf(recipe, "short")}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {sections.every(({ recipes }) => recipes.length === 0) && recipes.length > 0 && <p className="none">Nothing{wants ? ` in ${nameOfTag(wants)}` : ""} has “{search}”.</p>}
      </nav>

      <footer>
        {shelf?.journal && <Rounds unchecked={uncheckedIn(recipes).length} {...checking} />}
        {shelf?.journal && <SyncMark sync={shelf.sync} {...syncing} />}
        <div className="tools">
          <Tool icon="undo" label={undoing.steps.undo ? `Undo: ${undoing.steps.undo}` : "Undo"} disabled={!undoing.steps.undo} onClick={undoing.onUndo} />
          <Tool icon="redo" label={undoing.steps.redo ? `Redo: ${undoing.steps.redo}` : "Redo"} disabled={!undoing.steps.redo} onClick={undoing.onRedo} />
          <span />
          <Tool icon="tag" label={unsorted > 0 ? `Tag where ${unsorted} are from` : "Every recipe has a source"} current={open === "/sources"} disabled={unsorted === 0 && open !== "/sources"} onClick={() => onOpen("/sources")} />
          <Tool icon="snapshots" label="Snapshots" current={open === "/snapshots"} disabled={!shelf?.journal} onClick={() => onOpen("/snapshots")} />
          <Tool icon="settings" label="Settings" current={open === "/settings"} disabled={!shelf} onClick={() => onOpen("/settings")} />
        </div>
      </footer>
    </aside>
  );
}

type ToolProps = { icon: "undo" | "redo" | "tag" | "snapshots" | "settings"; label: string; current?: boolean; disabled: boolean; onClick: () => void };
const Tool = ({ icon, label, current, disabled, onClick }: ToolProps) => (
  <button type="button" className="tool" aria-label={label} title={label} aria-current={current ? "page" : undefined} disabled={disabled} onClick={onClick}>
    <Icon name={icon} />
  </button>
);

// Every recipe Claude has not read, in one go. Gone once it has read them all.
function Rounds({ unchecked, round, going, halted, onStart, onStop, onSignIn }: Checking & { unchecked: number }) {
  if (going && round) {
    return (
      <div className="round">
        <progress max={round.total} value={round.done + round.failed} aria-label="Recipes checked" />
        <button type="button" className="press" onClick={onStop}>
          Stop
        </button>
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
        Check {unchecked} with Claude
      </button>
      {round && round.failed > 0 && <p role="status">{round.failed} failed</p>}
    </div>
  );
}

// What needs doing, drawn small: a change on its way to Day One, the number to
// put right, and which parts are written. Only Claude's findings count, since
// going by names alone is wrong too often to call out from here.
function Aside({ recipe, waiting, refused }: { recipe: Shelved; waiting: boolean; refused: boolean }) {
  const findings = recipe.check?.by === "claude" ? openIn(recipe).length : 0;
  return (
    <>
      {(waiting || refused) && (
        <span className={refused ? "aside pencil" : "aside"} role="img" aria-label={refused ? "Day One refused this change" : "Not sent to Day One yet"} title={refused ? "Day One refused this change" : "Not sent to Day One yet"}>
          <Icon name={refused ? "cross" : "up"} />
        </span>
      )}
      {findings > 0 && (
        <span className="aside count" role="img" aria-label={`${findings} to fix`} title={`${findings} to fix`}>
          {findings}
        </span>
      )}
      <Parts missing={recipe.missing} />
    </>
  );
}

function Parts({ missing }: Pick<Shelved, "missing">) {
  const needs = `Needs ${missingOf({ missing })}`;
  return missing.length === 0 ? null : (
    <span className="parts" role="img" aria-label={needs} title={needs}>
      {(["ingredients", "directions", "photo"] as const).map((part) => (
        <span key={part} className={missing.includes(part) ? undefined : "has"} />
      ))}
    </span>
  );
}
