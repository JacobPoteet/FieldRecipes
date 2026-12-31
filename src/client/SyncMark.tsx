import { useEffect, useState } from "react";
import type { Problem, Sync } from "../shared/check.ts";
import { Icon } from "./icons.tsx";
import { matchOf, whenOf, type Match } from "./words.ts";

export type Syncing = { busy: boolean; problem: Problem | null; onSync: (() => void) | null };

const ICONS = { same: "tick", old: "again", unknown: "again", ahead: "send", refused: "cross", broken: "cross" } as const satisfies Record<Match | "broken", string>;

// This PC and Day One with a line between them: whole when both hold the same
// recipes, dashed when nobody has looked lately, broken when they could not
// meet. Pressing it syncs.
export function SyncMark({ sync, busy, problem, onSync }: Syncing & { sync: Sync }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const clock = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(clock);
  }, []);
  const match = problem ? "broken" : matchOf(sync, now);
  const count = match === "refused" ? sync.refused.length : match === "ahead" ? sync.waiting.length : null;
  const when = sync.at === null ? null : whenOf(sync.at, now);
  const said = {
    same: `Same as Day One at ${when}`,
    old: `Same as Day One at ${when}, not checked since`,
    unknown: "Not compared with Day One yet",
    ahead: `${count} not sent to Day One yet`,
    refused: `Day One refused ${count}`,
    broken: problem?.error.replace(/\.$/, "") ?? "",
  }[match];
  return (
    <div className="syncing">
      <button type="button" className={`sync ${busy ? "busy" : match}`} disabled={!onSync} aria-label={busy ? "Syncing with Day One" : `${said}. Sync now.`} title={busy ? "Syncing" : `${said}. Sync now.`} onClick={() => onSync?.()}>
        <span>This PC</span>
        <i />
        {!busy && (
          <b>
            <Icon name={ICONS[match]} />
            {count ?? (match === "broken" ? null : when)}
          </b>
        )}
        <i />
        <span>Day One</span>
      </button>
      <p role="status" className={match === "broken" || match === "refused" ? undefined : "unseen"}>
        {busy ? "" : said}
      </p>
    </div>
  );
}
