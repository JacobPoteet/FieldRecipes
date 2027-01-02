import { useEffect, useState, type FormEvent } from "react";
import type { Shelf, Snapshot } from "../shared/check.ts";
import type { RecipeDiff } from "../shared/diff.ts";
import { api, problemOf } from "./api.ts";
import { Label } from "./Engraving.tsx";

type Pair = { from: string; to: string };

// Every snapshot, newest first, and what changed between the two that are
// marked: the left mark is where to start from, the right where to end.
export function Snapshots({ shelf, onOpen }: { shelf: Shelf; onOpen: (id: string) => void }) {
  const [all, setAll] = useState<Snapshot[] | null>(null);
  const [picked, setPicked] = useState<Pair | null>(null);
  const [found, setFound] = useState<{ pair: Pair; changes: RecipeDiff[] } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [taking, setTaking] = useState(false);
  const pair = picked ?? latest(all ?? []);
  const { from, to } = pair ?? {};

  // Reading the shelf takes one when something changed.
  useEffect(() => {
    let here = true;
    api.snapshots().then((all) => here && setAll(all), (error: unknown) => here && setProblem(problemOf(error).error));
    return () => void (here = false);
  }, [shelf]);
  useEffect(() => {
    if (!from || !to) return;
    let here = true;
    api.compare(from, to).then(
      (changes) => {
        if (!here) return;
        setFound({ pair: { from, to }, changes });
        setProblem(null);
      },
      (error: unknown) => here && setProblem(problemOf(error).error),
    );
    return () => void (here = false);
  }, [from, to]);

  const take = async (event: FormEvent) => {
    event.preventDefault();
    setTaking(true);
    try {
      setAll(await api.snap(name));
      setName("");
      setProblem(null);
    } catch (error) {
      setProblem(problemOf(error).error);
    } finally {
      setTaking(false);
    }
  };

  const place = (id: string | undefined) => all?.findIndex((each) => each.id === id) ?? -1;
  const [older, newer] = [place(from), place(to)];
  const changes = found && found.pair.from === from && found.pair.to === to ? found.changes : null;
  const here = new Set(shelf.recipes.map(({ id }) => id));
  return (
    <article className="snapshots">
      <Label small top="pinyon">
        <h1>Snapshots</h1>
      </Label>
      <form onSubmit={(event) => void take(event)}>
        <input type="text" aria-label="Name for the snapshot" placeholder="Name, if you like" maxLength={80} value={name} onChange={(event) => setName(event.target.value)} autoComplete="off" />
        <button type="submit" className="press" disabled={taking}>
          Take snapshot
        </button>
      </form>
      {problem && (
        <p className="pencil" role="alert">
          {problem}
        </p>
      )}

      {all && all.length > 0 && (
        <ol className="taken">
          {all.map(({ id, at, name, changed, count }, i) => (
            <li key={id} className={i >= newer && i <= older ? "between" : undefined}>
              {all.length > 1 && (
                <>
                  <input type="radio" name="from" aria-label={`Compare from ${stamp(at)}`} checked={id === from} disabled={i <= newer} onChange={() => setPicked({ from: id, to: to! })} />
                  <input type="radio" name="to" aria-label={`Compare to ${stamp(at)}`} checked={id === to} disabled={older >= 0 && i >= older} onChange={() => setPicked({ from: from!, to: id })} />
                </>
              )}
              <button type="button" disabled={!all[i + 1]} title="See what changed here" onClick={() => setPicked({ from: all[i + 1]!.id, to: id })}>
                <time dateTime={new Date(at).toISOString()}>{stamp(at)}</time>
                <span className="called">{name}</span>
                <span className="when">{changed === null ? `${count} recipes` : changed === 0 ? "" : `${changed} changed`}</span>
              </button>
            </li>
          ))}
        </ol>
      )}

      {changes && (
        <section className="changes" aria-live="polite">
          {changes.length === 0 && <p>No difference.</p>}
          {changes.map((change) => (
            <section key={change.id}>
              <h2>
                {here.has(change.id) ? (
                  <button type="button" onClick={() => onOpen(change.id)}>
                    {change.title ?? "No title yet"}
                  </button>
                ) : (
                  (change.title ?? "No title yet")
                )}
                {change.change !== "changed" && <span className="when">{change.change === "added" ? "new" : "removed"}</span>}
              </h2>
              {change.change === "changed" && (
                <dl>
                  {change.parts.length === 0 && (
                    <div>
                      <dt>Style</dt>
                      <dd>Bold or italics only</dd>
                    </div>
                  )}
                  {change.parts.map(({ part, lines }) => (
                    <div key={part}>
                      <dt>{part}</dt>
                      <dd>
                        {lines.map((line, i) => (
                          <p key={i}>{line ? line.map(({ kind, text }, j) => (kind === "gone" ? <del key={j}>{text}</del> : kind === "added" ? <ins key={j}>{text}</ins> : <span key={j}>{text}</span>)) : <span className="skipped">…</span>}</p>
                        ))}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </section>
          ))}
        </section>
      )}
    </article>
  );
}

// The last change there was, up to now. One snapshot alone has nothing to be
// held against.
export function latest(all: readonly Snapshot[]): Pair | null {
  const change = all.findIndex(({ changed }) => changed);
  const from = (change >= 0 && all[change + 1]) || all[1];
  return from ? { from: from.id, to: all[0]!.id } : null;
}

const stamp = (at: number) => new Date(at).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
