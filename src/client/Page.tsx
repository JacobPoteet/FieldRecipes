import { useState, type ReactNode } from "react";
import { openIn, textAt, type Check, type Finding, type Part, type Problem, type Shelved, type Spot } from "../shared/check.ts";
import { itemsOf, type Line } from "../shared/recipe.ts";
import { api, problemOf } from "./api.ts";
import { capital, dayOf, missingOf, nameOf, piecesOf, type Mark } from "./words.ts";

export type Change = (id: string, change: Partial<Shelved>) => void;

// What someone points at: an ingredient, or something in the list of findings.
type Pointed = { kind: "item" | "unlisted" | "slip"; index: number };
type Pointing = (kind: Pointed["kind"], index: number) => object;

export function Page({ recipe, onChange }: { recipe: Shelved; onChange: Change }) {
  const [hovered, setHovered] = useState<Pointed | null>(null);
  // A click holds the mark, since a long step may need scrolling to.
  const [held, setHeld] = useState<Pointed | null>(null);
  const pointed = hovered ?? held;
  const { check } = recipe;
  const items = itemsOf(recipe);
  const open = openIn(recipe);
  const unused = new Map(open.flatMap((each) => (each.kind === "unused" ? [[each.index, each]] : [])));

  const pointing: Pointing = (kind, index) => ({
    onPointerEnter: () => setHovered({ kind, index }),
    onPointerLeave: () => setHovered(null),
    onFocus: () => setHovered({ kind, index }),
    onBlur: () => setHovered(null),
    onClick: () => setHeld((held) => (held?.kind === kind && held.index === index ? null : { kind, index })),
    "aria-pressed": held?.kind === kind && held.index === index,
  });

  const inStep = ({ step, at, end }: { step: number; at: number; end: number }): Spot => ({ part: "step", place: step, at, end });
  const spotsOf = ({ kind, index }: Pointed): Spot[] => {
    if (!check) return [];
    if (kind === "item") return (check.uses[index] ?? []).map(inStep);
    const spot = kind === "unlisted" ? check.unlisted[index] : check.slips[index];
    return !spot ? [] : "part" in spot ? [spot] : [inStep(spot)];
  };
  const lit = pointed ? spotsOf(pointed) : [];
  const marksOn = (part: Part, place: number): Mark[] => {
    const here = (spot: Spot) => spot.part === part && spot.place === place;
    return [
      ...lit.filter(here).map(({ at, end }): Mark => ({ at, end, kind: "lit" })),
      ...open.flatMap((finding): Mark[] => {
        if (finding.kind === "unused") return [];
        const [spot] = spotsOf({ kind: finding.kind, index: finding.index });
        if (!spot || !here(spot)) return [];
        return [finding.kind === "slip" ? { at: spot.at, end: spot.end, kind: "slip", fix: check!.slips[finding.index]!.fix } : { at: spot.at, end: spot.end, kind: "unlisted" }];
      }),
    ];
  };

  const mark = async (finding: Finding | null) => {
    setHovered(null);
    setHeld(null);
    onChange(recipe.id, { fine: await api.fine(recipe.id, finding?.key ?? null) });
  };

  // Where each group's first ingredient stands among them all.
  const firsts = recipe.groups.map((_, i) => recipe.groups.slice(0, i).reduce((sum, group) => sum + group.items.length, 0));
  return (
    <article>
      <header>
        <h1 className={recipe.title ? undefined : "untitled"}>{recipe.title ? <Words line={[{ text: recipe.title }]} marks={marksOn("title", 0)} /> : nameOf(recipe)}</h1>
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

      {check && <Checked recipe={recipe} check={check} open={open} pointing={pointing} mark={mark} onChange={onChange} />}

      <div className="columns">
        <section>
          <h2>Ingredients</h2>
          {items.length === 0 && <Blank lines={5} />}
          {recipe.groups.map((group, i) => (
            <div key={i} className="group">
              {group.name && <h3>{group.name}</h3>}
              <ul className="items">
                {group.items.map((item, place) => {
                  const index = firsts[i]! + place;
                  const finding = unused.get(index);
                  const words = <Words line={[{ text: item }]} marks={marksOn("item", index)} />;
                  if (!check) return <li key={index}>{words}</li>;
                  return (
                    <li key={index}>
                      <button type="button" className="item" {...pointing("item", index)}>
                        <span className="what">
                          {words}
                          {finding && <Circle />}
                        </span>
                        <span className={finding ? "where pencil" : "where"}>{stepsOf(check, index)}</span>
                      </button>
                      {finding && <Fine what={`${item}, not used`} onFine={() => mark(finding)} />}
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
              <li key={step} className={lit.some((spot) => spot.part === "step" && spot.place === step) ? "lit" : undefined}>
                <Words line={line} marks={marksOn("step", step)} />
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
                <Words line={line} marks={marksOn("note", i)} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}

const Field = ({ name, children }: { name: string; children: ReactNode }) => (
  <div>
    <dt>{name}</dt>
    <dd>
      {children || (
        <>
          &nbsp;<span className="unseen">none</span>
        </>
      )}
    </dd>
  </div>
);

function stepsOf(check: Check, item: number): string {
  const steps = [...new Set(check.uses[item]!.map((use) => use.step + 1))];
  return steps.length === 0 ? "not used" : `${steps.length === 1 ? "step" : "steps"} ${steps.join(", ")}`;
}

function Words({ line, marks = [] }: { line: Line; marks?: Mark[] }) {
  return piecesOf(line, marks).map((piece, i) => {
    let words: ReactNode = piece.text;
    if (piece.italic) words = <em>{words}</em>;
    if (piece.bold) words = <strong>{words}</strong>;
    if (piece.unlisted) words = <span className="unlisted">{words}</span>;
    if (piece.slip) words = <del>{words}</del>;
    if (piece.lit) words = <mark>{words}</mark>;
    return (
      <span key={i}>
        {words}
        {piece.fix && <ins> {piece.fix}</ins>}
      </span>
    );
  });
}

// For a finding he meant. It comes off the page, and is not counted again.
function Fine({ what, onFine }: { what: string; onFine: () => Promise<void> }) {
  const [failed, setFailed] = useState(false);
  return (
    <button type="button" className="fine" aria-label={`This is fine: ${what}`} onClick={() => void onFine().catch(() => setFailed(true))}>
      {failed ? "not saved" : "fine"}
    </button>
  );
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

type CheckedProps = { recipe: Shelved; check: Check; open: Finding[]; pointing: Pointing; mark: (finding: Finding | null) => Promise<void>; onChange: Change };

// What the check found, a line for each kind.
function Checked({ recipe, check, open, pointing, mark, onChange }: CheckedProps) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [signing, setSigning] = useState(false);
  const items = check.uses.length;
  const of = (kind: Finding["kind"]) => open.filter((finding) => finding.kind === kind);
  const [unused, unlisted, slips] = [of("unused").length, of("unlisted"), of("slip")];

  const ask = async () => {
    setBusy(true);
    setProblem(null);
    setSigning(false);
    try {
      onChange(recipe.id, { check: await api.check(recipe.id) });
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
          <p>{unused === 0 ? "The directions account for every ingredient." : `By name alone, the directions leave out ${unused} of ${items} ingredients.`} Claude can read them closely, and find misspellings and what the list lacks.</p>
        ) : (
          <>
            {open.length === 0 && <p>{recipe.fine.length > 0 ? "Nothing is left to fix." : "Every ingredient is used, the list lacks nothing, and the spelling is right."}</p>}
            {unused > 0 && (
              <p>
                {unused} of {items} ingredients {unused === 1 ? "is" : "are"} never used.
              </p>
            )}
            {unlisted.length > 0 && (
              <p>
                Not in the list:{" "}
                {unlisted.map((finding, i) => {
                  const { name, step } = check.unlisted[finding.index]!;
                  return (
                    <span key={finding.index} className="found">
                      <button type="button" {...pointing("unlisted", finding.index)}>
                        <span className="unlisted">{capital(name)}</span> (step {step + 1})
                      </button>
                      <Fine what={`${name}, not in the list`} onFine={() => mark(finding)} />
                      {i < unlisted.length - 1 && ", "}
                    </span>
                  );
                })}
              </p>
            )}
            {slips.length > 0 && (
              <p>
                Spelling:{" "}
                {slips.map((finding, i) => {
                  const slip = check.slips[finding.index]!;
                  const word = textAt(recipe, slip).slice(slip.at, slip.end);
                  return (
                    <span key={finding.index} className="found">
                      <button type="button" {...pointing("slip", finding.index)}>
                        <del>{word}</del> <ins>{slip.fix}</ins>
                      </button>
                      <Fine what={`the spelling of ${word}`} onFine={() => mark(finding)} />
                      {i < slips.length - 1 && ", "}
                    </span>
                  );
                })}
              </p>
            )}
          </>
        )}
        {recipe.fine.length > 0 && (
          <p className="marked">
            You marked {recipe.fine.length} as fine.{" "}
            <button type="button" className="fine" onClick={() => void mark(null).catch((error: unknown) => setProblem(problemOf(error)))}>
              Show {recipe.fine.length === 1 ? "it" : "them"} again
            </button>
          </p>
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
