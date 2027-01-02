import { useEffect, useState } from "react";
import type { Journal, Shelf } from "../shared/check.ts";
import type { SettingsChange } from "../shared/settings.ts";
import { nameOfTag, tagFrom } from "../shared/tags.ts";
import { api, problemOf } from "./api.ts";
import { Label } from "./Engraving.tsx";

export type OnSettings = (change: SettingsChange, label?: string) => Promise<void>;

export function SettingsPage({ shelf, onSettings }: { shelf: Shelf; onSettings: OnSettings }) {
  const { settings, journal } = shelf;
  const [journals, setJournals] = useState<Journal[]>(journal ? [journal] : []);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let here = true;
    api.journals().then((all) => here && setJournals(all), (error: unknown) => here && setProblem(problemOf(error).error));
    return () => void (here = false);
  }, []);
  const set: OnSettings = async (change, label) => {
    setProblem(null);
    await onSettings(change, label).catch((error: unknown) => setProblem(problemOf(error).error));
  };

  return (
    <article className="settings">
      <Label small top="larch">
        <h1>Settings</h1>
      </Label>
      <div>
        <label htmlFor="journal">Recipes journal</label>
        <select id="journal" value={journal?.id ?? ""} onChange={(event) => void set({ journal: event.target.value }, "journal")}>
          {!journal && <option value="" />}
          {journals.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="auto">Keep in sync</label>
        <input id="auto" type="checkbox" checked={settings.autoSync} onChange={(event) => void set({ autoSync: event.target.checked }, "keep in sync")} />
        <p>When the app opens, and when you come back to it.</p>
      </div>
      <div>
        <label htmlFor="extras">Groups of extras</label>
        <ListInput id="extras" list={settings.extras} onList={(extras) => void set({ extras }, "extras groups")} />
        <p>Never counted as forgotten.</p>
      </div>
      <div>
        <label htmlFor="hide">Fold extras away</label>
        <input id="hide" type="checkbox" checked={settings.hideExtras} onChange={(event) => void set({ hideExtras: event.target.checked }, "fold extras away")} />
      </div>
      <div>
        <label htmlFor="sources">Where recipes are from</label>
        <ListInput id="sources" list={settings.sources.map(nameOfTag)} onList={(names) => void set({ sources: tagsOf(names) }, "source tags")} />
        <p>Tags. A recipe gets one of them.</p>
      </div>
      <div>
        <label htmlFor="always">On every new recipe</label>
        <ListInput id="always" list={settings.always.map(nameOfTag)} onList={(names) => void set({ always: tagsOf(names) }, "tags on new recipes")} />
      </div>
      <div>
        <label htmlFor="calm">Still the firelight</label>
        <input id="calm" type="checkbox" checked={settings.calm} onChange={(event) => void set({ calm: event.target.checked }, "still the firelight")} />
      </div>
      {problem && (
        <p className="pencil" role="alert">
          {problem}
        </p>
      )}
    </article>
  );
}

const tagsOf = (names: readonly string[]) => [...new Set(names.flatMap((name) => tagFrom(name, []) ?? []))];

// A list typed with commas, taken once the typing is over.
function ListInput({ id, list, onList }: { id: string; list: readonly string[]; onList: (list: string[]) => void }) {
  const take = (text: string) => {
    const typed = text.split(",").map((name) => name.trim()).filter(Boolean);
    if (typed.join() !== list.join()) onList(typed);
  };
  const written = list.join(", ");
  return <input key={written} id={id} type="text" defaultValue={written} autoComplete="off" spellCheck={false} onBlur={(event) => take(event.target.value)} onKeyDown={(event) => event.key === "Enter" && take(event.currentTarget.value)} />;
}
