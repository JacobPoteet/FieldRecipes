import { useEffect, useState } from "react";
import type { Journal, Shelf } from "../shared/check.ts";
import type { SettingsChange } from "../shared/settings.ts";
import { api, problemOf } from "./api.ts";

export type OnSettings = (change: SettingsChange, label?: string) => Promise<void>;

export function SettingsPage({ shelf, onSettings }: { shelf: Shelf; onSettings: OnSettings }) {
  const { settings, journal } = shelf;
  const [journals, setJournals] = useState<Journal[]>(journal ? [journal] : []);
  const [problem, setProblem] = useState<string | null>(null);
  const written = settings.extras.join(", ");

  useEffect(() => {
    let here = true;
    api.journals().then((all) => here && setJournals(all), (error: unknown) => here && setProblem(problemOf(error).error));
    return () => void (here = false);
  }, []);
  const set: OnSettings = async (change, label) => {
    setProblem(null);
    await onSettings(change, label).catch((error: unknown) => setProblem(problemOf(error).error));
  };
  const setExtras = (text: string) => {
    const extras = text.split(",").map((name) => name.trim()).filter(Boolean);
    if (extras.join() !== settings.extras.join()) void set({ extras }, "extras groups");
  };

  return (
    <article className="settings">
      <h1>Settings</h1>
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
        <input
          key={written}
          id="extras"
          type="text"
          defaultValue={written}
          autoComplete="off"
          onBlur={(event) => setExtras(event.target.value)}
          onKeyDown={(event) => event.key === "Enter" && setExtras(event.currentTarget.value)}
        />
        <p>Never counted as forgotten.</p>
      </div>
      <div>
        <label htmlFor="hide">Fold extras away</label>
        <input id="hide" type="checkbox" checked={settings.hideExtras} onChange={(event) => void set({ hideExtras: event.target.checked }, "fold extras away")} />
      </div>
      {problem && (
        <p className="pencil" role="alert">
          {problem}
        </p>
      )}
    </article>
  );
}
