import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Problem, Shelf, Shelved } from "../shared/check.ts";
import { draftOf, isBlank, newDraft, type Draft } from "../shared/draft.ts";
import type { SettingsChange } from "../shared/settings.ts";
import { tagsIn } from "../shared/tags.ts";
import { api, problemOf } from "./api.ts";
import { Camp, Front, Glow, useMood } from "./camp/Camp.tsx";
import { Leaves, type Turning } from "./camp/leaves.ts";
import { useOpening } from "./camp/opening.ts";
import { Contents } from "./Contents.tsx";
import { Cook, START, type Cooking } from "./Cook.tsx";
import { DraftPage, type How } from "./DraftPage.tsx";
import { Label } from "./Engraving.tsx";
import { Page } from "./Page.tsx";
import { goRound, uncheckedIn, type Round } from "./rounds.ts";
import { SettingsPage } from "./SettingsPage.tsx";
import { Sources } from "./Sources.tsx";
import { Snapshots } from "./Snapshots.tsx";
import { Typing } from "./typing.ts";
import { History, type Steps } from "./undo.ts";
import { nameOf, sectionsOf } from "./words.ts";

// A recipe's id, or one of the notebook's own pages: "/snapshots", "/settings".
const fromHash = () => decodeURIComponent(location.hash.slice(1)) || null;

// Coming back to the window sooner than this reads nothing again.
const FRESH_MS = 15_000;
// And sooner than this does not sync again.
const SYNC_MS = 10 * 60_000;
// Typing that stops for this long is one step to undo.
const REST_MS = 1200;
const TAGGED_MS = 15_000;

// Whether one thing comes before another in the index, which is the way the
// page turns to it.
const isBefore = (to: string, from: string | null): boolean => {
  const entry = (id: string) => document.querySelector(`.cover [data-to="${CSS.escape(id)}"]`);
  const [there, here] = [entry(to), from === null ? null : entry(from)];
  return !!there && !!here && (here.compareDocumentPosition(there) & Node.DOCUMENT_POSITION_PRECEDING) !== 0;
};

const unfinished = ({ standing }: Shelved) => standing === "empty" || standing === "partial";

export function App() {
  const [shelf, setShelf] = useState<Shelf | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState<"loading" | "syncing" | null>("loading");
  const [unsynced, setUnsynced] = useState<Problem | null>(null);
  // Recipes a sync changed that he has not turned to since.
  const [news, setNews] = useState<ReadonlySet<string>>(new Set());
  const [open, setOpen] = useState(fromHash);
  const [round, setRound] = useState<Round | null>(null);
  const [halted, setHalted] = useState<Problem | null>(null);
  const [going, setGoing] = useState(false);
  const [steps, setSteps] = useState<Steps>({ undo: null, redo: null });
  const taken = useMemo(() => new History(setSteps), []);
  // False once a save has failed, until one works.
  const [saved, setSaved] = useState(true);
  // When a tag was last changed, until the sync that sends it.
  const [tagged, setTagged] = useState<number | null>(null);
  // The recipe he is cooking, and how far along each one is until the app closes.
  const [atStove, setAtStove] = useState<string | null>(null);
  const [cooked, setCooked] = useState<Record<string, Cooking>>({});
  const leave = useCallback(() => setAtStove(null), []);
  const stop = useRef(false);
  const page = useRef<HTMLElement>(null);
  const air = useRef<HTMLDivElement>(null);
  const leaves = useMemo(() => new Leaves(), []);
  const turning = useRef<Turning | null>(null);
  const shown = useRef<string | null>(null);
  const mood = useMood(shelf?.settings.calm ?? false);
  const book = useOpening(shelf !== null || problem !== null);
  // When the shelf was last asked for, and how often something on it changed
  // here: an answer asked for before a change would put the old one back.
  const asked = useRef(0);
  const changes = useRef(0);

  const live = useRef<Shelf | null>(null);
  useEffect(() => {
    live.current = shelf;
  }, [shelf]);
  const typing = useMemo(() => {
    const onSaved = (error: unknown) => {
      setSaved(error === null);
      if (error) setProblem(problemOf(error));
    };
    return new Typing({ save: api.putDraft, onSaved });
  }, []);
  // Typing still under way, which is one step to undo.
  const burst = useRef<{ field: string; before: Draft; after: Draft; timer: ReturnType<typeof setTimeout> } | null>(null);

  const failed = useCallback((error: unknown) => {
    setProblem(problemOf(error));
    setBusy(null);
  }, []);
  const read = useCallback(async (ask: () => Promise<Shelf> = api.shelf): Promise<Shelf> => {
    asked.current = Date.now();
    const now = () => changes.current + typing.saves;
    let before = now();
    let shelf = await ask();
    const { news } = shelf;
    while (now() !== before) {
      before = now();
      shelf = await api.shelf();
    }
    setShelf({ ...shelf, drafts: typing.over(shelf.drafts) });
    setProblem(null);
    setBusy(null);
    return { ...shelf, news };
  }, [typing]);
  // The recipes stay on the page when Day One cannot be reached.
  const sync = useCallback(async () => {
    setBusy("syncing");
    try {
      const { news } = await read(api.sync);
      setUnsynced(null);
      setNews((before) => new Set([...before, ...news]));
    } catch (error) {
      setUnsynced(problemOf(error));
      setBusy(null);
    }
  }, [read]);

  const load = () => {
    setBusy("loading");
    read().catch(failed);
  };

  // `busy` starts out as loading, for this.
  useEffect(() => void read().then((shelf) => (shelf.journal && shelf.settings.autoSync ? sync() : undefined), failed), [read, sync, failed]);
  useEffect(() => {
    if (tagged === null || busy !== null || going || !live.current?.settings.autoSync) return;
    const later = setTimeout(() => {
      setTagged(null);
      void sync();
    }, TAGGED_MS);
    return () => clearTimeout(later);
  }, [tagged, busy, going, sync]);
  useEffect(() => {
    const follow = () => setOpen(fromHash());
    // Something may have changed in Day One meanwhile. A failure here keeps
    // the page as it was; the next press of a button says what is wrong.
    const back = () => {
      if (busy !== null || going || Date.now() - asked.current < FRESH_MS) return;
      if (shelf?.journal && shelf.settings.autoSync && Date.now() - (shelf.sync.at ?? 0) > SYNC_MS) void sync();
      else read().catch(() => undefined);
    };
    addEventListener("hashchange", follow);
    addEventListener("focus", back);
    return () => {
      removeEventListener("hashchange", follow);
      removeEventListener("focus", back);
    };
  }, [busy, going, read, sync, shelf]);

  const turnTo = useCallback((to: string) => {
    turning.current = page.current && to !== shown.current ? leaves.take(page.current, isBefore(to, shown.current)) : null;
    history.replaceState(null, "", `#${encodeURIComponent(to)}`);
    setOpen(to);
    setNews((news) => new Set([...news].filter((id) => id !== to)));
    page.current?.scrollTo({ top: 0 });
  }, [leaves]);

  const putDraft = useCallback((draft: Draft) => {
    typing.put(draft);
    setShelf((shelf) => shelf && { ...shelf, drafts: typing.over(shelf.drafts) });
  }, [typing]);
  // Undoing turns to the draft, so that it shows what it did.
  const stepOf = useCallback((label: string, before: Draft, after: Draft) => {
    const put = async (draft: Draft) => {
      putDraft({ ...draft, edited: Date.now() });
      turnTo(draft.id);
    };
    return { label, undo: () => put(before), redo: () => put(after) };
  }, [putDraft, turnTo]);
  const rest = useCallback(() => {
    const typed = burst.current;
    if (!typed) return;
    clearTimeout(typed.timer);
    burst.current = null;
    void taken.did(stepOf(`typing in ${typed.field}`, typed.before, typed.after));
  }, [taken, stepOf]);
  const onEdit = useCallback((id: string, to: (draft: Draft) => Draft, how: How) => {
    const before = typing.unsaved().find((draft) => draft.id === id) ?? live.current?.drafts.find((draft) => draft.id === id);
    if (!before) return;
    const after = { ...to(before), edited: Date.now() };
    if ("typing" in how) {
      const typed = burst.current;
      if (typed && (typed.field !== how.typing || typed.before.id !== id)) rest();
      else if (typed) clearTimeout(typed.timer);
      burst.current = { field: how.typing, before: burst.current?.before ?? before, after, timer: setTimeout(rest, REST_MS) };
    } else {
      rest();
      void taken.did(stepOf(how.label, before, after));
    }
    putDraft(after);
  }, [typing, taken, rest, stepOf, putDraft]);
  const begin = () => {
    const blank = shelf?.drafts.find((draft) => isBlank(draft) && !draft.of);
    if (blank) return turnTo(blank.id);
    const id = crypto.randomUUID().replaceAll("-", "").toUpperCase();
    putDraft(newDraft(id, Date.now(), shelf?.settings.always ?? []));
    turnTo(id);
  };
  // A draft of what an entry has so far. The entry stays as it is.
  const finish = (recipe: Shelved) => {
    const begun = shelf?.drafts.find(({ of }) => of === recipe.id);
    if (begun) return turnTo(begun.id);
    const id = crypto.randomUUID().replaceAll("-", "").toUpperCase();
    putDraft(draftOf(recipe, id, Date.now()));
    turnTo(id);
  };
  const send = async (id: string) => {
    rest();
    await typing.flush(id);
    changes.current++;
    const shelf = await api.send(id);
    setShelf({ ...shelf, drafts: typing.over(shelf.drafts) });
    turnTo(id);
    void sync();
  };

  const back = useCallback(() => {
    rest();
    void taken.undo().catch(failed);
  }, [taken, failed, rest]);
  const forth = useCallback(() => {
    rest();
    void taken.redo().catch(failed);
  }, [taken, failed, rest]);
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (!(event.ctrlKey || event.metaKey) || event.altKey || (key !== "z" && key !== "y")) return;
      // What someone types has an undo of its own, except in a draft.
      const field = (event.target as Element).closest?.("input:not([type=checkbox]):not([type=radio]), select, textarea");
      if (field && (!field.closest(".draft") || field.closest(".tags, .interview"))) return;
      event.preventDefault();
      if (key === "y" || event.shiftKey) forth();
      else back();
    };
    addEventListener("keydown", press);
    return () => removeEventListener("keydown", press);
  }, [back, forth]);

  const change = useCallback((id: string, change: Partial<Shelved>) => {
    changes.current++;
    setShelf((shelf) => shelf && { ...shelf, recipes: shelf.recipes.map((each) => (each.id === id ? { ...each, ...change } : each)), drafts: change.fine ? shelf.drafts.map((each) => (each.id === id ? { ...each, fine: change.fine! } : each)) : shelf.drafts });
  }, []);

  const setTo = async (change: SettingsChange) => {
    const settings = await api.set(change);
    changes.current++;
    setShelf((shelf) => shelf && { ...shelf, settings });
    // The server reads the recipes by these.
    if (change.extras || change.journal) await read();
  };
  // Settings and marks can be taken back. The order of the index is not worth
  // a step.
  const onSettings = async (change: SettingsChange, label?: string): Promise<void> => {
    if (!shelf) return;
    const now: Record<string, unknown> = { ...shelf.settings, journal: shelf.journal?.id };
    const before = Object.fromEntries(Object.keys(change).map((key) => [key, now[key]])) as SettingsChange;
    // No journal at all is nothing to go back to.
    if (!label || (change.journal && !before.journal)) return setTo(change);
    await taken.do({ label, redo: () => setTo(change), undo: () => setTo(before) });
  };
  const onFine = ({ id, fine }: Pick<Shelved, "id" | "fine">, keys: string[], label: string) => {
    const mark = async (keys: string[]) => change(id, { fine: await api.fine(id, keys) });
    return taken.do({ label, redo: () => mark(keys), undo: () => mark(fine) });
  };

  // Tags go to Day One a little after the last one, so that tagging many is
  // one sync.
  const onTags = ({ id, tags }: Shelved, to: string[], label: string) => {
    const put = async (next: string[], before: string[]) => {
      change(id, { tags: next });
      try {
        const { sync } = await api.tag(id, next);
        setShelf((shelf) => shelf && { ...shelf, sync });
        setTagged(Date.now());
      } catch (error) {
        change(id, { tags: before });
        throw error;
      }
    };
    // Shown at once: Day One's tool takes a moment, and the next recipe should
    // not wait for it.
    change(id, { tags: to });
    void taken.do({ label, redo: () => put(to, tags), undo: () => put(tags, to) }).catch(failed);
  };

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

  const own = open?.startsWith("/") ? open : null;
  const draft = shelf?.drafts.find(({ id }) => id === open) ?? null;
  const next = shelf?.recipes.find((recipe) => unfinished(recipe) && !shelf.drafts.some(({ of }) => of === recipe.id)) ?? null;
  const known = tagsIn(shelf?.recipes ?? []).map(({ tag }) => tag);
  const recipe = !shelf || own || draft ? null : (shelf.recipes.find(({ id }) => id === open) ?? sectionsOf(shelf.recipes, shelf.settings)[0]?.recipes[0] ?? null);

  const here = own ?? draft?.id ?? recipe?.id ?? null;
  useLayoutEffect(() => {
    shown.current = here;
    if (turning.current && page.current && air.current) leaves.turn(turning.current, page.current, air.current);
    turning.current = null;
  }, [here, leaves]);

  const byTheFire = (notebook: ReactNode) => (
    <>
      <Camp mood={mood} />
      {notebook}
    </>
  );
  if (recipe && recipe.id === atStove) {
    return byTheFire(
      <div className={`book cooking ${mood}`}>
        <div className="cast" aria-hidden="true" />
        <main className="page">
          <Cook recipe={recipe} cooking={cooked[recipe.id] ?? START} onCooking={(cooking) => setCooked({ ...cooked, [recipe.id]: cooking })} onDone={leave} />
        </main>
        <Glow mood={mood} />
      </div>,
    );
  }
  return byTheFire(
    <div className={`book ${mood}`} ref={book}>
      <Front />
      <Contents
        shelf={shelf}
        open={here}
        news={news}
        syncing={{ busy: busy === "syncing", problem: unsynced, onSync: busy === null && !going ? () => void sync() : null }}
        undoing={{ steps, onUndo: back, onRedo: forth }}
        checking={{ round, going, halted, onStart: () => void checkAll(), onStop: () => (stop.current = true), onSignIn: signIn }}
        onNew={shelf?.journal ? begin : null}
        onOpen={turnTo}
        onSort={(change) => void onSettings(change).catch(failed)}
      />
      <main className="page" ref={page} aria-busy={busy === "loading"}>
        {problem && (
          <div className="problem" role="alert">
            <p>{problem.error}</p>
            <button type="button" className="press" disabled={busy !== null} onClick={load}>
              Try again
            </button>
          </div>
        )}
        {shelf && !shelf.journal && !own && <Choose shelf={shelf} onChoose={(journal) => void onSettings({ journal }).catch(failed)} />}
        {shelf?.journal && !recipe && !draft && !own && <p className="blank">The {shelf.journal.name} journal has no entries on this PC yet.</p>}
        {draft && shelf && (
          <DraftPage
            key={draft.id}
            draft={draft}
            settings={shelf.settings}
            known={known}
            saved={saved}
            onEdit={(to, how) => onEdit(draft.id, to, how)}
            onFlush={() => typing.flush(draft.id)}
            onSend={() => send(draft.id)}
            onFine={(keys, what) => onFine(draft, keys, `${what} in ${draft.title || "the draft"}`)}
            onSettings={onSettings}
            onNext={next ? () => finish(next) : null}
          />
        )}
        {recipe && shelf && (
          <Page
            key={recipe.id}
            recipe={recipe}
            settings={shelf.settings}
            onCheck={(check) => change(recipe.id, { check })}
            onFine={(keys, what) => onFine(recipe, keys, `${what} in ${nameOf(recipe)}`)}
            onSettings={onSettings}
            finishing={unfinished(recipe) || shelf.drafts.some(({ of }) => of === recipe.id) ? { begun: shelf.drafts.some(({ of }) => of === recipe.id), onFinish: () => finish(recipe) } : null}
            onCook={recipe.steps.length > 0 ? () => setAtStove(recipe.id) : null}
            tagging={{ known, onTags: (tags, label) => onTags(recipe, tags, `${label} on ${nameOf(recipe)}`) }}
          />
        )}
        {shelf && own === "/sources" && <Sources recipes={shelf.recipes} settings={shelf.settings} onTags={onTags} />}
        {shelf && own === "/settings" && <SettingsPage shelf={shelf} onSettings={onSettings} />}
        {shelf?.journal && own === "/snapshots" && <Snapshots shelf={shelf} onOpen={turnTo} />}
        {!shelf && busy && <p className="blank">Reading your recipes.</p>}
      </main>
      <div className="leaves" ref={air} aria-hidden="true" inert />
      <Glow mood={mood} />
    </div>,
  );
}

function Choose({ shelf, onChoose }: { shelf: Shelf; onChoose: (id: string) => void }) {
  return (
    <section className="choose">
      <Label small top="hemlock">
        <h1>Which journal holds your recipes?</h1>
      </Label>
      <p>Field Recipes reads only the one you pick.</p>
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
