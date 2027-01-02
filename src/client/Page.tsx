import { useState, type CSSProperties, type ReactNode } from "react";
import { openIn, textAt, type Check, type Finding, type Part, type Problem, type Shelved, type Spot } from "../shared/check.ts";
import { amountIn, figuresIn, remarkIn } from "../shared/amounts.ts";
import { engravingsOf, evergreenOf } from "../shared/engravings.ts";
import { isExtra, itemsOf, type Group, type Line } from "../shared/recipe.ts";
import { without, type Settings } from "../shared/settings.ts";
import { nameOfTag } from "../shared/tags.ts";
import { api, problemOf } from "./api.ts";
import { Label } from "./Engraving.tsx";
import { Icon } from "./icons.tsx";
import type { OnSettings } from "./SettingsPage.tsx";
import { Tags } from "./Tags.tsx";
import { capital, dayOf, missingOf, nameOf, piecesOf, type Mark } from "./words.ts";

// `what` says in a few words what was marked, for the undo button.
type OnFine = (keys: string[], what: string) => Promise<void>;

// What someone points at: an ingredient, or something in the list of findings.
type Pointed = { kind: "item" | "unlisted" | "slip"; index: number };
type Pointing = (kind: Pointed["kind"], index: number) => object;

type Props = { recipe: Shelved; settings: Settings; onCheck: (check: Check) => void; onFine: OnFine; onSettings: OnSettings; tagging?: Tagging; finishing?: { begun: boolean; onFinish: () => void } | null; onCook?: (() => void) | null };
// Left out where the tags are only shown.
type Tagging = { known: string[]; onTags: (tags: string[], label: string) => void };

export function Page({ recipe, settings, onCheck, onFine, onSettings, tagging, finishing, onCook }: Props) {
  const [hovered, setHovered] = useState<Pointed | null>(null);
  // A click holds the mark, since a long step may need scrolling to.
  const [held, setHeld] = useState<Pointed | null>(null);
  const pointed = hovered ?? held;
  const { check } = recipe;
  const asking = useAsking(recipe.id, onCheck);
  const items = itemsOf(recipe);
  const extras = isExtra(recipe);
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

  const mark = async (finding: Finding, what: string) => {
    setHovered(null);
    setHeld(null);
    await onFine([...recipe.fine, finding.key], what);
  };

  // Where each group's first ingredient stands among them all.
  const firsts = recipe.groups.map((_, i) => recipe.groups.slice(0, i).reduce((sum, group) => sum + group.items.length, 0));
  return (
    <article>
      <header>
        <Label top={evergreenOf(recipe.id)} drawn={engravingsOf(recipe)}>
          <h1 className={recipe.title ? undefined : "untitled"}>{recipe.title ? <Words line={[{ text: recipe.title }]} marks={marksOn("title", 0)} /> : nameOf(recipe)}</h1>
          {recipe.yields && <p className="yields">{recipe.yields}</p>}
        </Label>
        <div className="facts">
          <dl className="form">
            <Field name="Date">{dayOf(recipe, "long")}</Field>
            <Field name="Photos">{recipe.photos > 0 ? String(recipe.photos) : null}</Field>
            {!tagging && <Field name="Tags">{recipe.tags.map(nameOfTag).join(", ")}</Field>}
          </dl>
          {check && <AskClaude check={check} clear={open.length === 0} asking={asking} />}
          {onCook && (
            <button type="button" className="press" onClick={onCook}>
              Cook
            </button>
          )}
        </div>
        {tagging && <Tags tags={recipe.tags} sources={settings.sources} {...tagging} />}
        {(recipe.missing.length > 0 || finishing) && (
          <div className="needs">
            {recipe.missing.length > 0 && <p className="pencil">Needs {missingOf(recipe)}</p>}
            {finishing && (
              <button type="button" className="press" onClick={finishing.onFinish}>
                {finishing.begun ? "Open your draft" : "Finish it"}
              </button>
            )}
          </div>
        )}
        {recipe.intro.map((line, i) => (
          <p key={i}>
            <Words line={line} />
          </p>
        ))}
      </header>

      {check && <Checked recipe={recipe} check={check} open={open} pointing={pointing} mark={mark} onFine={onFine} asking={asking} />}

      <div className="columns">
        <section>
          <h2>Ingredients</h2>
          {items.length === 0 && <Blank lines={5} />}
          {recipe.groups.map((group, i) => (
            <div key={i} className={group.extra ? "group extra" : "group"}>
              {group.name && <Heading group={group} settings={settings} onSettings={onSettings} />}
              {!(group.extra && settings.hideExtras) && (
                <ul className="items" style={{ "--amount": `${amountWidth(group.items)}ch` } as CSSProperties}>
                  {group.items.map((item, place) => {
                    const index = firsts[i]! + place;
                    const finding = unused.get(index);
                    const words = <Ingredient item={item} marks={marksOn("item", index)} />;
                    if (!check) return <li key={index}>{words}</li>;
                    return (
                      <li key={index}>
                        <button type="button" className="item" {...pointing("item", index)}>
                          <span className="what">
                            {words}
                            {finding && <Circle nth={[...unused.keys()].indexOf(index)} />}
                          </span>
                          <span className={finding ? "where pencil" : "where"}>{stepsOf(check, index, extras[index]!)}</span>
                        </button>
                        {finding && <Fine what={`${item}, not used`} onFine={() => mark(finding, item)} />}
                      </li>
                    );
                  })}
                </ul>
              )}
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

      <section>
        <h2>Notes</h2>
        {recipe.notes.length === 0 && <Blank lines={2} />}
        <ul className="notes">
          {recipe.notes.map((line, i) => (
            <li key={i}>
              <Words line={line} marks={marksOn("note", i)} />
            </li>
          ))}
        </ul>
      </section>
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

function stepsOf(check: Check, item: number, extra: boolean): string {
  const steps = [...new Set(check.uses[item]!.map((use) => use.step + 1))];
  if (steps.length === 0) return extra ? "" : "not used";
  return `${steps.length === 1 ? "step" : "steps"} ${steps.join(", ")}`;
}

// A group's name. Any of them can be made one of extras, which need not be
// used, for every recipe with a group of that name.
function Heading({ group, settings, onSettings }: { group: Group; settings: Settings; onSettings: OnSettings }) {
  const name = group.name!;
  const set = (change: Parameters<OnSettings>[0], label: string) => void onSettings(change, label).catch(() => undefined);
  return (
    <h3>
      {name}
      {group.extra && (
        <button type="button" className="fine" aria-expanded={!settings.hideExtras} onClick={() => set({ hideExtras: !settings.hideExtras }, settings.hideExtras ? "show extras" : "fold extras away")}>
          {settings.hideExtras ? `show ${group.items.length}` : "hide"}
        </button>
      )}
      <button type="button" className="fine turn" onClick={() => set({ extras: group.extra ? without(settings.extras, name) : [...settings.extras, name] }, `${name} as extras`)}>
        {group.extra ? "not extras" : "make extras"}
      </button>
    </h3>
  );
}

// Wide enough for the longest amount in a group, so that they line up. A
// fraction is drawn narrower than it is written.
export const amountWidth = (items: readonly string[]): number =>
  Math.min(6, Math.max(0, ...items.map((item) => figuresIn(item.slice(0, amountIn(item))).reduce((sum, each) => sum + ("text" in each ? each.text.length : each.whole.length + 1.6), 0))));

// The amount, the thing, and any remark after a dash, each in its own weight.
export function Ingredient({ item, marks }: { item: string; marks: Mark[] }) {
  const [amount, remark] = [amountIn(item), remarkIn(item)];
  const part = (from: number, to: number) => <Words line={[{ text: item.slice(from, to) }]} marks={marks.flatMap((mark) => (mark.at < to && mark.end > from ? [{ ...mark, at: Math.max(mark.at, from) - from, end: Math.min(mark.end, to) - from }] : []))} />;
  return (
    <span className="ingredient">
      <span className="amount">{amount > 0 && part(0, amount)}</span>
      <span>
        {part(amount, remark)}
        {remark < item.length && <span className="remark">{part(remark, item.length)}</span>}
      </span>
    </span>
  );
}

const Figures = ({ text }: { text: string }) =>
  figuresIn(text).map((each, i) =>
    "text" in each ? (
      each.text
    ) : (
      <span key={i} className="figure">
        {each.whole}
        {each.gap && <span className="gap">{each.gap}</span>}
        <span className="fraction">
          {each.top}/{each.bottom}
        </span>
      </span>
    ),
  );

export function Words({ line, marks = [] }: { line: Line; marks?: Mark[] }) {
  return piecesOf(line, marks).map((piece, i) => {
    let words: ReactNode = <Figures text={piece.text} />;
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
// where it began and keeps its thickness when stretched. They are drawn one
// after another.
const Circle = ({ nth }: { nth: number }) => (
  <svg className="circle" style={{ "--nth": Math.min(nth, 6) } as CSSProperties} viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">
    <path d="M12 7C34 1 72 1 90 8c10 5 11 18 1 25-17 8-62 8-81 2C-1 30 0 13 16 5 26 1 38 2 46 3" vectorEffect="non-scaling-stroke" />
  </svg>
);

// Asking Claude to read it, and what stopped that.
type Asking = { busy: boolean; problem: Problem | null; signing: boolean; ask: () => Promise<void>; signIn: () => Promise<void>; fail: (error: unknown) => void };
function useAsking(id: string, onCheck: (check: Check) => void): Asking {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [signing, setSigning] = useState(false);
  const fail = (error: unknown) => setProblem(problemOf(error));
  const ask = async () => {
    setBusy(true);
    setProblem(null);
    setSigning(false);
    try {
      onCheck(await api.check(id));
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  };
  const signIn = async () => {
    try {
      await api.signIn();
      setSigning(true);
    } catch (error) {
      fail(error);
    }
  };
  return { busy, problem, signing, ask, signIn, fail };
}

function AskClaude({ check, clear, asking: { busy, problem, signing, ask, signIn } }: { check: Check; clear: boolean; asking: Asking }) {
  if (problem?.fix === "claude" && !signing) {
    return (
      <button type="button" className="press" onClick={() => void signIn()}>
        Sign in to Claude
      </button>
    );
  }
  if (check.by === "name" || problem) {
    return (
      <button type="button" className="press" disabled={busy} onClick={() => void ask()}>
        {busy ? "Claude is reading" : "Check with Claude"}
      </button>
    );
  }
  return (
    clear && (
      <p className="passed">
        <Icon name="tick" /> Checked
      </p>
    )
  );
}

type CheckedProps = { recipe: Shelved; check: Check; open: Finding[]; pointing: Pointing; mark: (finding: Finding, what: string) => Promise<void>; onFine: OnFine; asking: Asking };

// What the check found that no ingredient can show for itself.
function Checked({ recipe, check, open, pointing, mark, onFine, asking: { problem, signing, fail } }: CheckedProps) {
  const of = (kind: Finding["kind"]) => open.filter((finding) => finding.kind === kind);
  const [unlisted, slips] = [of("unlisted"), of("slip")];

  return (
    <section className={unlisted.length + slips.length + recipe.fine.length > 0 || problem ? "check" : "check nothing"} aria-live="polite">
      <dl>
        {unlisted.length > 0 && (
          <div>
            <dt>Not listed</dt>
            {unlisted.map((finding) => {
              const { name } = check.unlisted[finding.index]!;
              return (
                <dd key={finding.index}>
                  <button type="button" {...pointing("unlisted", finding.index)}>
                    <span className="unlisted">{capital(name)}</span>
                  </button>
                  <Fine what={`${name}, not listed`} onFine={() => mark(finding, name)} />
                </dd>
              );
            })}
          </div>
        )}
        {slips.length > 0 && (
          <div>
            <dt>Spelling</dt>
            {slips.map((finding) => {
              const slip = check.slips[finding.index]!;
              const word = textAt(recipe, slip).slice(slip.at, slip.end);
              return (
                <dd key={finding.index}>
                  <button type="button" {...pointing("slip", finding.index)}>
                    <del>{word}</del> <ins>{slip.fix}</ins>
                  </button>
                  <Fine what={`the spelling of ${word}`} onFine={() => mark(finding, word)} />
                </dd>
              );
            })}
          </div>
        )}
      </dl>
      <div className="does">
        {problem && !signing && (
          <p className="pencil" role="alert">
            {problem.error}
          </p>
        )}
        {signing && <p>Finish signing in, then check again.</p>}
        {recipe.fine.length > 0 && (
          <button type="button" className="fine" onClick={() => void onFine([], "show all").catch(fail)}>
            {recipe.fine.length} marked fine, show
          </button>
        )}
      </div>
    </section>
  );
}
