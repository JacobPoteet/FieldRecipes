import { useRef, useState, type ClipboardEvent, type DragEvent, type ReactNode } from "react";
import type { Check, Drafted, Problem } from "../shared/check.ts";
import { recipeOfDraft, wordsOf, type Answered, type Draft, type Fields } from "../shared/draft.ts";
import { engravingsOf, evergreenOf } from "../shared/engravings.ts";
import { byName } from "../shared/match.ts";
import { itemsOf } from "../shared/recipe.ts";
import type { Settings } from "../shared/settings.ts";
import { applied, type Change, type FieldName, type Question } from "../shared/tidy.ts";
import { api, problemOf } from "./api.ts";
import { Label } from "./Engraving.tsx";
import { Interview } from "./Interview.tsx";
import { Lines } from "./Lines.tsx";
import { Page } from "./Page.tsx";
import { photoFrom, pictureIn } from "./photo.ts";
import type { OnSettings } from "./SettingsPage.tsx";
import { Tags } from "./Tags.tsx";

// `typing` in a field is one step to undo until it stops for a while, and
// anything else is a step with a label of its own.
export type How = { typing: string } | { label: string };
export type OnEdit = (to: (draft: Draft) => Draft, how: How) => void;
type Props = {
  draft: Drafted;
  settings: Settings;
  known: string[];
  saved: boolean;
  onEdit: OnEdit;
  // Resolves once the server has what is on the page.
  onFlush: () => Promise<void>;
  onSend: () => Promise<void>;
  onFine: (keys: string[], what: string) => Promise<void>;
  onSettings: OnSettings;
  // Begins on another from the backlog, when there is one.
  onNext: (() => void) | null;
};
type Doing = "sort" | "tidy" | "ask" | "answer" | "send" | "photo" | null;
// A question keeps the line it is about, since lines move.
type Asked = Question & { about: string | null };
type Marks = { made: Change[]; waiting: Change[]; asked: Asked[] };

const NONE: Marks = { made: [], waiting: [], asked: [] };
const NAMES: Record<FieldName, string> = { title: "the title", yields: "the yield", ingredients: "ingredients", steps: "directions", notes: "notes" };

export function DraftPage({ draft, settings, known, saved, onEdit, onFlush, onSend, onFine, onSettings, onNext }: Props) {
  const [doing, setDoing] = useState<Doing>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [marks, setMarks] = useState<Marks>(NONE);
  const [reading, setReading] = useState(false);
  const [pasting, setPasting] = useState(false);
  const [over, setOver] = useState(false);
  // Claude's check is of the words it read, and no longer of any typed since.
  const [checked, setChecked] = useState<{ words: string; check: Check } | null>(null);
  const [questions, setQuestions] = useState<string[] | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  const recipe = recipeOfDraft(draft, settings.extras);
  const words = wordsOf(draft);
  // One from the backlog has a title and nothing else.
  const empty = ![...draft.ingredients, ...draft.steps, ...draft.notes].some((line) => line.trim());
  const type = (field: FieldName, change: Partial<Fields>) => onEdit((draft) => ({ ...draft, ...change }), { typing: NAMES[field] });

  const work = async (what: Doing, task: () => Promise<void>) => {
    setDoing(what);
    setProblem(null);
    try {
      await task();
    } catch (error) {
      setProblem(error instanceof Error && !("problem" in error) && error.message ? { error: error.message } : problemOf(error));
    } finally {
      setDoing(null);
    }
  };
  const sort = () =>
    work("sort", async () => {
      const sorted = await api.sort(draft, draft.rough);
      onEdit((draft) => ({ ...draft, ...sorted }), { label: "sort into place" });
      setMarks(NONE);
      setPasting(false);
    });
  const tidy = () =>
    work("tidy", async () => {
      const { changes, questions } = await api.tidy(draft);
      const made = changes.filter(({ small }) => small);
      if (made.length > 0) onEdit((draft) => made.reduce<Draft>(applied, draft), { label: `${made.length} small ${made.length === 1 ? "fix" : "fixes"}` });
      const lineAt = ({ field, place }: Question) => {
        const line = place === null ? null : typeof draft[field] === "string" ? (draft[field] as string) : (draft[field] as string[])[place];
        // The question may be about a line that was just corrected.
        return line == null ? null : (made.find((change) => change.field === field && change.from === line)?.to[0] ?? line);
      };
      setMarks({ made, waiting: changes.filter(({ small }) => !small), asked: questions.map((each) => ({ ...each, about: lineAt(each) })) });
    });
  const ask = async (fields: Fields, talk: Answered[]) => setQuestions(await api.ask(fields, talk));
  // His answers go in, and the next questions follow from what it says then.
  const answer = (told: Answered[]) =>
    work("answer", async () => {
      const now = await api.answer(draft, told);
      const talk = [...draft.talk, ...told];
      onEdit((draft) => ({ ...draft, ...now, talk }), { label: "your answers" });
      await ask(now, talk);
    });
  const addPhoto = (file: Blob) =>
    work("photo", async () => {
      const { photo } = await api.addPhoto(draft.id, await photoFrom(file));
      onEdit((draft) => ({ ...draft, photo }), { label: "add the photo" });
    });

  const take = (change: Change) => {
    onEdit((draft) => applied(draft, change), { label: "Claude’s rewording" });
    drop(change);
  };
  const putBack = (change: Change) => {
    onEdit((draft) => applied(draft, { ...change, from: change.to[0]!, to: [change.from] }), { label: "put my words back" });
    drop(change);
  };
  const drop = (gone: Change | Asked) => setMarks(({ made, waiting, asked }) => ({ made: made.filter((each) => each !== gone), waiting: waiting.filter((each) => each !== gone), asked: asked.filter((each) => each !== gone) }));

  // What Claude has to say about a line, right under it.
  const under = (field: FieldName) => (text: string): ReactNode => {
    const made = marks.made.find((each) => each.field === field && each.to[0] === text);
    const waiting = marks.waiting.find((each) => each.field === field && each.from === text);
    const asked = marks.asked.filter((each) => each.field === field && each.about === text);
    return (
      <>
        {made && (
          <p className="said">
            <del>{made.from}</del>
            <button type="button" className="fine" onClick={() => putBack(made)}>
              put back
            </button>
          </p>
        )}
        {waiting && (
          <div className="offer">
            {waiting.to.map((line, i) => (
              <p key={i}>{line}</p>
            ))}
            <button type="button" className="fine" onClick={() => take(waiting)}>
              use this
            </button>
            <button type="button" className="fine" onClick={() => drop(waiting)}>
              keep mine
            </button>
          </div>
        )}
        {asked.map((each) => (
          <Ask key={each.question} asked={each} onDrop={() => drop(each)} />
        ))}
      </>
    );
  };
  // Questions about a whole part, or about a line that is gone.
  const loose = (field: FieldName) => {
    const lines = typeof draft[field] === "string" ? [draft[field] as string] : (draft[field] as string[]);
    return marks.asked.filter((each) => each.field === field && !(each.about?.trim() && lines.includes(each.about))).map((each) => <Ask key={each.question} asked={each} onDrop={() => drop(each)} />);
  };

  const paste = (event: ClipboardEvent) => {
    const picture = pictureIn(event.clipboardData);
    if (!picture || event.clipboardData.types.includes("text/plain")) return;
    event.preventDefault();
    void addPhoto(picture);
  };
  const dropped = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    const picture = pictureIn(event.dataTransfer);
    if (picture) void addPhoto(picture);
  };
  const preview = async () => {
    if (!reading) await onFlush().catch(() => undefined);
    setReading(!reading);
  };

  const bar = (
    <div className="bar">
      <button type="button" className="press" disabled={!words.trim()} aria-pressed={reading} onClick={() => void preview()}>
        {reading ? "Write" : "Preview"}
      </button>
      {!reading && (
        <button type="button" className="press" disabled={!words.trim() || doing !== null} onClick={() => void tidy()}>
          {doing === "tidy" ? "Claude is reading" : "Tidy with Claude"}
        </button>
      )}
      {!reading && !questions?.length && (
        <button type="button" className="press" disabled={doing !== null} onClick={() => void work("ask", () => ask(draft, draft.talk))}>
          {doing === "ask" ? "Claude is thinking" : "Ask me"}
        </button>
      )}
      {draft.of ? (
        <button
          type="button"
          className="press send"
          disabled={!draft.ready && recipe.missing.some((part) => part !== "photo")}
          title="It goes into its entry once Day One’s tool can change one safely"
          onClick={() => onEdit((draft) => ({ ...draft, ready: draft.ready ? null : Date.now() }), { label: draft.ready ? "not finished" : "finished" })}
        >
          {draft.ready ? "Not finished after all" : "Finished"}
        </button>
      ) : (
      <button type="button" className="press send" disabled={!recipe.title || doing !== null} title={recipe.title ? undefined : "It needs a title"} onClick={() => void work("send", onSend)}>
        {doing === "send" ? "Sending" : "Send to Day One"}
      </button>
      )}
      {draft.of && draft.ready && onNext && (
        <button type="button" className="press" onClick={onNext}>
          Next unfinished one
        </button>
      )}
      <span className="grow" />
      <span className="pencil when" role="status">
        {saved ? "" : "not saved"}
      </span>
      <button type="button" className="fine" onClick={() => onEdit((draft) => ({ ...draft, discarded: Date.now() }), { label: "throw the draft away" })}>
        throw away
      </button>
    </div>
  );
  const trouble = problem && (
    <p className="pencil trouble" role="alert">
      {problem.error}{" "}
      {problem.fix === "claude" && (
        <button type="button" className="fine" onClick={() => void work(null, api.signIn as () => Promise<never>)}>
          sign in to Claude
        </button>
      )}
    </p>
  );

  if (reading) {
    const check = itemsOf(recipe).length === 0 || recipe.steps.length === 0 ? null : checked?.words === words ? checked.check : byName(recipe);
    return (
      <>
        <div className="draft reading">
          {bar}
          {trouble}
        </div>
        <Page recipe={{ ...recipe, check, fine: draft.fine }} settings={settings} onCheck={(check) => setChecked({ words, check })} onFine={onFine} onSettings={onSettings} />
      </>
    );
  }
  return (
    <article className={over ? "draft over" : "draft"} onPaste={paste} onDragOver={(event) => {
      event.preventDefault();
      setOver(true);
    }} onDragLeave={() => setOver(false)} onDrop={dropped}>
      {bar}
      {trouble}
      <header>
        <Label small top={evergreenOf(draft.id)} drawn={engravingsOf(recipe)}>
          <textarea className="titled" rows={1} aria-label="Title" placeholder="Title" value={draft.title} onChange={(event) => type("title", { title: event.target.value.replace(/\n/g, " ") })} />
        </Label>
        {draft.title.trim() && under("title")(draft.title)}
        <dl className="form">
          <div>
            <dt>
              <label htmlFor="yields">Yields</label>
            </dt>
            <dd>
              <input id="yields" type="text" value={draft.yields} autoComplete="off" onChange={(event) => type("yields", { yields: event.target.value })} />
            </dd>
          </div>
          <div className="photo">
            <dt>Photo</dt>
            <dd>
              <button type="button" className="fine" disabled={doing === "photo"} onClick={() => picker.current?.click()}>
                {doing === "photo" ? "adding" : draft.photo ? "change" : "choose, drop or paste"}
              </button>
              {draft.photo && (
                <button type="button" className="fine" onClick={() => onEdit((draft) => ({ ...draft, photo: null }), { label: "take the photo off" })}>
                  remove
                </button>
              )}
              <input
                ref={picker}
                type="file"
                accept="image/*"
                hidden
                onChange={(event) => {
                  const [file] = event.target.files ?? [];
                  event.target.value = "";
                  if (file) void addPhoto(file);
                }}
              />
            </dd>
          </div>
        </dl>
        <Tags tags={draft.tags} known={known} sources={settings.sources} onTags={(tags, label) => onEdit((draft) => ({ ...draft, tags }), { label })} />
      </header>
      {draft.photo && <img className="snap" src={`/api/photos/${draft.photo}`} alt="The dish" />}

      {questions && questions.length > 0 && <Interview key={questions.join()} questions={questions} busy={doing === "answer"} onAnswer={(told) => void answer(told)} onStop={() => setQuestions(null)} />}
      {questions?.length === 0 && doing === null && <p className="asked">No more questions. Someone could cook this.</p>}

      {questions?.length ? null : empty || pasting ? (
        <section className="rough">
          <textarea aria-label="Rough notes" placeholder="Paste a recipe or type it roughly here, or fill in the page below." value={draft.rough} onChange={(event) => onEdit((draft) => ({ ...draft, rough: event.target.value }), { typing: "rough notes" })} />
          <button type="button" className="press" disabled={!draft.rough.trim() || doing !== null} onClick={() => void sort()}>
            {doing === "sort" ? "Sorting" : "Sort into place"}
          </button>
        </section>
      ) : (
        <button type="button" className="fine more" onClick={() => {
          onEdit((draft) => ({ ...draft, rough: "" }), { label: "new rough notes" });
          setPasting(true);
        }}>
          add rough notes
        </button>
      )}

      <div className="columns">
        <section>
          <h2>Ingredients</h2>
          <Lines name="Ingredients" lines={draft.ingredients} hint="2 cups flour" under={under("ingredients")} onType={(ingredients) => type("ingredients", { ingredients })} />
          {loose("ingredients")}
          {!draft.ingredients.some((line) => /:\s*$/.test(line)) && <p className="hint">Extras: on a line starts a group of them</p>}
        </section>
        <section>
          <h2>Directions</h2>
          <Lines name="Directions" lines={draft.steps} numbered under={under("steps")} onType={(steps) => type("steps", { steps })} />
          {loose("steps")}
        </section>
      </div>
      <section>
        <h2>Notes</h2>
        <Lines name="Notes" lines={draft.notes} under={under("notes")} onType={(notes) => type("notes", { notes })} />
        {loose("notes")}
        {loose("yields")}
        {loose("title")}
      </section>
    </article>
  );
}

const Ask = ({ asked, onDrop }: { asked: Asked; onDrop: () => void }) => (
  <p className="said pencil">
    {asked.question}
    <button type="button" className="fine" onClick={onDrop}>
      fine
    </button>
  </p>
);
