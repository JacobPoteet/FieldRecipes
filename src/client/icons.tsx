import type { ReactNode } from "react";

// Small line drawings, all on a 20 by 20 square in the ink around them.
const DRAWN = {
  undo: <path d="M7 4 3 8l4 4M3 8h9a5 5 0 0 1 0 10H8" />,
  redo: <path d="m13 4 4 4-4 4m4-4H8a5 5 0 0 0 0 10h4" />,
  snapshots: <path d="M2.5 6.5h3.7l1.3-2h5l1.3 2h3.7v9.5h-15zM10 14a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" />,
  tag: <path d="M3 3.5h6.5l7.5 7.5-6 6L3.5 9.5zM6.7 7h.01" />,
  settings: <path d="M3 5h7m4 0h3M3 10h2m4 0h8M3 15h8m4 0h2M12 3v4M7 8v4M13 13v4" />,
  tick: <path pathLength={1} d="m4 10.5 4 4 8-9" />,
  again: <path d="M16 10a6 6 0 1 1-1.8-4.3L16 7.5M16 3.5v4h-4" />,
  cross: <path d="m5 5 10 10M15 5 5 15" />,
  send: <path d="M4 10h12m-5-5 5 5-5 5" />,
  plus: <path d="M10 4v12M4 10h12" />,
  up: <path d="M10 16V4M5 9l5-5 5 5" />,
  down: <path d="M10 4v12m-5-5 5 5 5-5" />,
} satisfies Record<string, ReactNode>;

export const Icon = ({ name }: { name: keyof typeof DRAWN }) => (
  <svg className="icon" viewBox="0 0 20 20" aria-hidden="true">
    {DRAWN[name]}
  </svg>
);
