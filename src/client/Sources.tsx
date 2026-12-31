import { useEffect, useState } from "react";
import type { Shelved } from "../shared/check.ts";
import type { Settings } from "../shared/settings.ts";
import { nameOfTag, sourceOf } from "../shared/tags.ts";
import { Page } from "./Page.tsx";
import { nameOf } from "./words.ts";

type Props = { recipes: Shelved[]; settings: Settings; onTags: (recipe: Shelved, tags: string[], label: string) => void };

const nothing = () => Promise.resolve();

// Goes through the recipes that do not say where they are from, one at a time.
// A number key tags one and brings the next. Undoing brings it back, since it
// is without a source again.
export function Sources({ recipes, settings, onTags }: Props) {
  const { sources } = settings;
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  const left = recipes.filter(({ tags }) => sourceOf(tags, sources) === null);
  const recipe = left.find(({ id }) => !skipped.has(id)) ?? null;

  useEffect(() => {
    if (!recipe) return;
    const press = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat || (event.target as Element).closest?.("input, select, textarea")) return;
      const source = sources[Number(event.key) - 1];
      if (source) onTags(recipe, [...recipe.tags, source], `tag ${nameOfTag(source)} on ${nameOf(recipe)}`);
      else if (event.key === "ArrowRight") setSkipped((skipped) => new Set([...skipped, recipe.id]));
      else return;
      event.preventDefault();
    };
    addEventListener("keydown", press);
    return () => removeEventListener("keydown", press);
  }, [recipe, sources, onTags]);

  return (
    <>
      <div className="sorting">
        <div className="bar">
          {recipe &&
            sources.slice(0, 9).map((source, i) => (
              <button key={source} type="button" className="press" onClick={() => onTags(recipe, [...recipe.tags, source], `tag ${nameOfTag(source)} on ${nameOf(recipe)}`)}>
                <kbd>{i + 1}</kbd> {nameOfTag(source)}
              </button>
            ))}
          {recipe && (
            <button type="button" className="fine" onClick={() => setSkipped(new Set([...skipped, recipe.id]))}>
              skip
            </button>
          )}
          {!recipe && left.length > 0 && (
            <button type="button" className="press" onClick={() => setSkipped(new Set())}>
              Go through the {left.length} skipped
            </button>
          )}
          {!recipe && left.length === 0 && <p>Every recipe has a source.</p>}
          <progress max={recipes.length} value={recipes.length - left.length} aria-label="Recipes with a source" />
          <span className="when">{left.length > 0 && `${left.length} left`}</span>
        </div>
      </div>
      {recipe && <Page key={recipe.id} recipe={{ ...recipe, check: null }} settings={settings} onCheck={nothing} onFine={nothing} onSettings={nothing} />}
    </>
  );
}
