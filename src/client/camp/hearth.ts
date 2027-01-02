// What the firelight and the book share. The light reads it on every frame, so
// it is a plain object and not React's state.
export const hearth = {
  // 1 as something lands beside the fire, dying away again.
  gust: 0,
  // Where we look: 0 out over the camp, 1 down at the book.
  tilt: 1,
  // While the book lands and opens, no page turns.
  opening: false,
  // True once the camp can be drawn.
  lit: false,
};

// "calm" holds the light still. In "still" nothing moves.
export type Mood = "full" | "calm" | "still";

export const stir = (gust: number): void => {
  hearth.gust = Math.max(hearth.gust, gust);
};

// How bright the fire is at a moment, around 1. Sines that never line up, so
// that it does not repeat where anyone could notice.
export const flickerAt = (seconds: number): number =>
  1 + 0.07 * Math.sin(seconds * 2.3) + 0.06 * Math.sin(seconds * 5.9 + 1.7) + 0.045 * Math.sin(seconds * 11.3 + 0.4) + 0.025 * Math.sin(seconds * 19.7 + 2.1);

export const noMotion = (): boolean => matchMedia("(prefers-reduced-motion: reduce)").matches;
// Where the page is under the cover, nothing swings: there is no spine.
export const isStacked = (): boolean => matchMedia("(max-width: 760px)").matches;
