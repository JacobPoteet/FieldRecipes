import type { ReactNode } from "react";
import type { Evergreen, Ingredient } from "../shared/engravings.ts";

// The old engravings (art/README.md), each in the one brown ink.
const DRAWN = import.meta.glob<string>("./art/ingredients/*.webp", { eager: true, import: "default", query: "?url" });
type Drawing = Ingredient | Evergreen;

// It inks itself in from the stem when it first shows, then stirs a little.
export const Engraving = ({ of, side }: { of: Drawing; side: "left" | "right" | "top" }) => (
  <span className={`engraving ${side}`} aria-hidden="true">
    <img key={of} src={DRAWN[`./art/ingredients/${of}.webp`]} alt="" draggable={false} />
  </span>
);

// A name in a ruled border with an evergreen over it, and what it is made from
// either side. One drawing alone faces itself, and none leaves the sides out.
type LabelProps = { top: Evergreen; drawn?: Ingredient[]; small?: boolean; children: ReactNode };
export function Label({ top, drawn: [left, right] = [], small, children }: LabelProps) {
  return (
    <div className={["label", small && "small", !left && "bare", left && !right && "facing"].filter(Boolean).join(" ")}>
      {left && <Engraving of={left} side="left" />}
      <Engraving of={top} side="top" />
      <div className="words">{children}</div>
      {left && <Engraving of={right ?? left} side="right" />}
    </div>
  );
}
