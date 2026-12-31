import { useState } from "react";
import { unusedIn, type Check, type Problem, type Shelved } from "../shared/check.ts";
import { itemsOf, type Line } from "../shared/recipe.ts";
import { api, problemOf } from "./api.ts";
import { capital, dayOf, missingOf, nameOf, piecesOf, type Mark } from "./words.ts";

// What someone points at: an ingredient, or a food the list lacks.
type Pointed = { kind: "item" | "unlisted"; at: number };

export function Page({ recipe, onChecked }: { recipe: Shelved; onChecked: (id: string, check: Check) => void }) {
  const [hovered, setHovered] = useState<Pointed | null>(null);
  // A click holds the mark, since a long step may need scrolling to.
  const [held, setHeld] = useState<Pointed | null>(null);
  const pointed = hovered ?? held;
  const { check } = recipe;
  const items = itemsOf(recipe);
  const unused = new Set(check ? unusedIn(check) : []);

  const pointing = (kind: Pointed["kind"], at: number) => ({
    onPointerEnter: () => setHovered({ kind, at }),
    onPointerLeave: () => setHovered(null),
    onFocus: () => setHovered({ kind, at }),
    onBlur: () => setHovered(null),
    onClick: () => setHeld((held) => (held?.kind === kind && held.at === at ? null : { kind, at })),
    "aria-pressed": held?.kind === kind && held.at === at,
  });

  const lit = !check || !pointed ? [] : pointed.kind === "item" ? (check.uses[pointed.at] ?? []) : [check.unlisted[pointed.at]!].filter(Boolean);
  const marksOn = (step: number): Mark[] => [...lit.filter((use) => use.step === step).map(({ at, end }) => ({ at, end, kind: "lit" as const })), ...(check?.unlisted ?? []).filter((each) => each.step === step).map(({ at, end }) => ({ at, end, kind: "unlisted" as const }))];

  // Where each group's first ingredient stands among them all.
  const firsts = recipe.groups.map((_, i) => recipe.groups.slice(0, i).reduce((sum, group) => sum + group.items.length, 0));
  return (
    <article>
      <header>
        <h1 className={recipe.title ? undefined : "untitled"}>{nameOf(recipe)}</h1>
        <dl className="form">
          <Field name="Date">{dayOf(recipe, "long")}</Field>
          <Field name="Yields">{recipe.yields}</Field>
          <Field name="Photos">{recipe.photos > 0 ? `${recipe.photos} in Day One` : null}</Field>
          <Field name="Tags">{recipe.tags.map((tag) => tag.replace(/^#/, "")).join(", ")}</Field>
        </dl>
        {recipe.missing.length > 0 && <p className="pencil needs">Needs {missingOf(recipe)}</p>}
        {recipe.intro.map((line, i) => (
          <p key={i}>
            <Words line={line} />
          </p>
        ))}
      </header>

      {check && <Checked recipe={recipe} check={check} items={items} pointing={pointing} onChecked={onChecked} />}

      <div className="columns">
        <section>
          <h2>Ingredients</h2>
          {items.length === 0 && <Blank lines={5} />}
          {recipe.groups.map((group, i) => (
            <div key={i} className="group">
              {group.name && <h3>{group.name}</h3>}
              <ul className="items">
                {group.items.map((item, place) => {
                  const at = firsts[i]! + place;
                  return (
                    <li key={at}>
                      {check ? (
                        <button type="button" className="item" {...pointing("item", at)}>
                          <span className="what">
                            {item}
                            {unused.has(at) && <Circle />}
                          </span>
                          <span className={unused.has(at) ? "where pencil" : "where"}>{unused.has(at) ? "not used" : stepsOf(check, at)}</span>
                        </button>
                      ) : (
                        <span className="item">{item}</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </section>

        <section>
          <h2>Directions</h2>
          {recipe.steps.length === 0 && <Blank lines={5} />}
          <ol className="steps">
            {recipe.steps.map((line, step) => (
              <li key={step} className={lit.some((use) => use.step === step) ? "lit" : undefined}>
                <Words line={line} marks={marksOn(step)} />
              </li>
            ))}
          </ol>
        </section>
      </div>

      {recipe.notes.length > 0 && (
        <section>
          <h2>Notes</h2>
          <ul className="notes">
            {recipe.notes.map((line, i) => (
              <li key={i}>
                <Words line={line} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}

const Field = ({ name, children }: { name: string; children: React.ReactNode }) => (
  <div>
    <dt>{name}</dt>
    <dd>{children || <>&nbsp;<span className="unseen">none</span></>}</dd>
  </div>
);

function stepsOf(check: Check, item: number): string {
  const steps = [...new Set(check.uses[item]!.map((use) => use.step + 1))];
  return `${steps.length === 1 ? "step" : "steps"} ${steps.join(", ")}`;
}

function Words({ line, marks = [] }: { line: Line; marks?: Mark[] }) {
  return piecesOf(line, marks).map((piece, i) => {
    let words: React.ReactNode = piece.text;
    if (piece.italic) words = <em>{words}</em>;
    if (piece.bold) words = <strong>{words}</strong>;
    if (piece.unlisted) words = <span className="unlisted">{words}</span>;
    return piece.lit ? <mark key={i}>{words}</mark> : <span key={i}>{words}</span>;
  });
}

// Empty lines to fill in, as a printed form leaves them.
const Blank = ({ lines }: { lines: number }) => (
  <div className="lines" role="img" aria-label="Nothing written yet">
    {Array.from({ length: lines }, (_, i) => (
      <div key={i} />
    ))}
  </div>
);

// Drawn round an ingredient by hand, whatever its size: the line overshoots
// where it began and keeps its thickness when stretched.
const Circle = () => (
  <svg className="circle" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">
    <path d="M12 7C34 1 72 1 90 8c10 5 11 18 1 25-17 8-62 8-81 2C-1 30 0 13 16 5 26 1 38 2 46 3" vectorEffect="non-scaling-stroke" />
  </svg>
);

type CheckedProps = { recipe: Shelved; check: Check; items: string[]; pointing: (kind: Pointed["kind"], at: number) => object; onChecked: (id: string, check: Check) => void };

// Both ways through the recipe, in a sentence each.
function Checked({ recipe, check, items, pointing, onChecked }: CheckedProps) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [signing, setSigning] = useState(false);
  const unused = unusedIn(check).length;

  const ask = async () => {
    setBusy(true);
    setProblem(null);
    setSigning(false);
    try {
      onChecked(recipe.id, await api.check(recipe.id));
    } catch (error) {
      setProblem(problemOf(error));
    } finally {
      setBusy(false);
    }
  };
  const signIn = async () => {
    try {
      await api.signIn();
      setSigning(true);
    } catch (error) {
      setProblem(problemOf(error));
    }
  };

  return (
    <section className="check" aria-live="polite">
      <div>
        {check.by === "name" ? (
          <p>{unused === 0 ? "The directions account for every ingredient." : `By name alone, the directions leave out ${unused} of ${items.length} ingredients.`} Claude can read them closely, and find what the list lacks.</p>
        ) : unused + check.unlisted.length === 0 ? (
          <p>Every ingredient is used, and the list lacks nothing.</p>
        ) : (
          <>
            {unused > 0 && (
              <p>
                {unused} of {items.length} ingredients {unused === 1 ? "is" : "are"} never used.
              </p>
            )}
            {check.unlisted.length > 0 && (
              <p>
                Not in the list:{" "}
                {check.unlisted.map((each, i) => (
                  <span key={i}>
                    {i > 0 && ", "}
                    <button type="button" className="found" {...pointing("unlisted", i)}>
                      <span className="unlisted">{capital(each.name)}</span> (step {each.step + 1})
                    </button>
                  </span>
                ))}
              </p>
            )}
          </>
        )}
        {problem && !signing && (
          <p className="pencil" role="alert">
            {problem.error}
          </p>
        )}
        {signing && <p>Finish signing in there, then check again.</p>}
      </div>
      <div className="does">
        {problem?.fix === "claude" && !signing ? (
          <button type="button" className="press" onClick={() => void signIn()}>
            Sign in to Claude
          </button>
        ) : (
          (check.by === "name" || problem) && (
            <button type="button" className="press" disabled={busy} onClick={() => void ask()}>
              {busy ? "Claude is reading" : "Check with Claude"}
            </button>
          )
        )}
        {check.by === "claude" && check.at && <p className="when">Claude checked this {new Date(check.at).toLocaleDateString("en-US", { month: "long", day: "numeric" })}</p>}
      </div>
    </section>
  );
}
