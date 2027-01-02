import { useEffect, type CSSProperties } from "react";
import type { Shelved } from "../shared/check.ts";
import { engravingsOf } from "../shared/engravings.ts";
import { byName } from "../shared/match.ts";
import { SCALES, scaleRecipe, type Scale } from "../shared/scale.ts";
import { Engraving } from "./Engraving.tsx";
import { Icon } from "./icons.tsx";
import { amountWidth, Ingredient, Words } from "./Page.tsx";
import { nameOf } from "./words.ts";

// How far along he is: what is ticked off, by place, and how much he makes.
export type Cooking = { scale: Scale; items: ReadonlySet<number>; steps: ReadonlySet<number> };
export const START: Cooking = { scale: 1, items: new Set(), steps: new Set() };

const NAMES: Record<Scale, string> = { 0.5: "½", 1: "1", 1.5: "1½", 2: "2", 3: "3" };

const turned = (ticked: ReadonlySet<number>, at: number): ReadonlySet<number> => {
  const now = new Set(ticked);
  if (!now.delete(at)) now.add(at);
  return now;
};

type Props = { recipe: Shelved; cooking: Cooking; onCooking: (cooking: Cooking) => void; onDone: () => void };

// The recipe across the room from the stove: large, with nothing else on the
// page, and the screen stays on.
export function Cook({ recipe: written, cooking, onCooking, onDone }: Props) {
  const { scale, items, steps } = cooking;
  const recipe = scaleRecipe(written, scale, (written.check ?? byName(written)).uses);
  const firsts = recipe.groups.map((_, i) => recipe.groups.slice(0, i).reduce((sum, group) => sum + group.items.length, 0));
  const next = recipe.steps.findIndex((_, step) => !steps.has(step));

  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let over = false;
    // It is let go whenever the window is hidden.
    const hold = async () => {
      if (document.visibilityState !== "visible" || (lock && !lock.released)) return;
      lock = await navigator.wakeLock.request("screen").catch(() => null);
      if (over) void lock?.release();
    };
    void hold();
    document.addEventListener("visibilitychange", hold);
    return () => {
      over = true;
      document.removeEventListener("visibilitychange", hold);
      void lock?.release();
    };
  }, []);
  useEffect(() => {
    const press = (event: KeyboardEvent) => event.key === "Escape" && onDone();
    addEventListener("keydown", press);
    return () => removeEventListener("keydown", press);
  }, [onDone]);

  return (
    <article className="cook">
      <div className="bar">
        <button type="button" className="press" title="Esc" onClick={onDone}>
          Close
        </button>
        <div className="scales" role="group" aria-label="How much to make">
          {SCALES.map((each) => (
            <button key={each} type="button" className="press" aria-label={`${each} times`} aria-pressed={each === scale} onClick={() => onCooking({ ...cooking, scale: each })}>
              {NAMES[each]}×
            </button>
          ))}
        </div>
        {scale !== 1 && <p>Times and pans are for 1×</p>}
        <span className="grow" />
        {items.size + steps.size > 0 && (
          <button type="button" className="fine" onClick={() => onCooking({ ...START, scale })}>
            untick all
          </button>
        )}
      </div>
      <div className="named">
        <div>
          <h1>{nameOf(recipe)}</h1>
          {recipe.yields && (
            <p className="yields">
              <Words line={[{ text: recipe.yields }]} />
            </p>
          )}
        </div>
        {engravingsOf(written).map((each, i) => (
          <Engraving key={each} of={each} side={i ? "right" : "left"} />
        ))}
      </div>
      {recipe.intro.map((line, i) => (
        <p key={i}>
          <Words line={line} />
        </p>
      ))}
      <div className="columns">
        <section>
          <h2>Ingredients</h2>
          {recipe.groups.map((group, i) => (
            <div key={i} className="group">
              {group.name && <h3>{group.name}</h3>}
              <ul className="items" style={{ "--amount": `${amountWidth(group.items)}ch` } as CSSProperties}>
                {group.items.map((item, place) => {
                  const index = firsts[i]! + place;
                  return (
                    <li key={index}>
                      <button type="button" className="ticks" role="checkbox" aria-checked={items.has(index)} onClick={() => onCooking({ ...cooking, items: turned(items, index) })}>
                        <span className="box">
                          <Icon name="tick" />
                        </span>
                        <Ingredient item={item} marks={[]} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </section>
        <section>
          <h2>Directions</h2>
          <ol className="steps">
            {recipe.steps.map((line, step) => (
              <li key={step} className={step === next ? "next" : undefined}>
                <button type="button" className="ticks" role="checkbox" aria-checked={steps.has(step)} onClick={() => onCooking({ ...cooking, steps: turned(steps, step) })}>
                  <span>
                    <Words line={line} />
                  </span>
                </button>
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
