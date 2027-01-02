import { useEffect, useRef, useState } from "react";
import cedar from "../art/camp/cedar.webp";
import fox from "../art/camp/fox.webp";
import moth from "../art/camp/moth.webp";
import pine from "../art/camp/pine.webp";
import { Engraving } from "../Engraving.tsx";
import { flickerAt, hearth, noMotion, type Mood } from "./hearth.ts";

const moodOf = (calm: boolean, still: boolean): Mood => (still ? "still" : calm ? "calm" : "full");

export function useMood(calm: boolean): Mood {
  const [still, setStill] = useState(noMotion);
  useEffect(() => {
    const asked = matchMedia("(prefers-reduced-motion: reduce)");
    const follow = () => setStill(asked.matches);
    asked.addEventListener("change", follow);
    return () => asked.removeEventListener("change", follow);
  }, []);
  return moodOf(calm, still);
}

// The camp behind the book, in old engravings. The fire is out of sight: only
// its light shows, and what that does not reach is dark.

// From the back: how far from the middle, and how tall. Their tops show over
// the book and their feet are lost in the dark.
const some = (n: number) => Math.abs(Math.sin(n * 127.1) * 43758.5) % 1;
const row = (count: number, low: number, high: number, seed: number) =>
  Array.from({ length: count }, (_, i) => [((i + 0.15 + some(seed + i) * 0.7) / count) * 230 - 115, low + some(seed + i + 0.5) * (high - low)] as const);
const ROWS = [
  ["far", row(34, 23, 33, 3)],
  ["mid", row(15, 27, 41, 71)],
  ["near", [[-93, 47], [-83, 37], [-57, 45], [-33, 38], [-23, 46], [34, 42], [47, 46], [75, 38], [86, 48], [108, 43]]],
] as const;

export function Camp({ mood }: { mood: Mood }) {
  const camp = useRef<HTMLDivElement>(null);

  // The book waits for the first picture before it lands.
  useEffect(() => {
    const drawings = [...camp.current!.querySelectorAll("img")].map((drawing) => drawing.decode().catch(() => undefined));
    void Promise.all(drawings).then(() => (hearth.lit = true));
  }, []);

  // The view follows the book down as it lands, and a gust dies away.
  useEffect(() => {
    let [next, before, tilt] = [0, performance.now(), -1];
    const draw = (now: number) => {
      // A window that was hidden comes back with one very long frame.
      hearth.gust *= Math.exp(-Math.min(0.05, (now - before) / 1000) * 2.4);
      before = now;
      if (tilt !== hearth.tilt) {
        tilt = hearth.tilt;
        camp.current?.style.setProperty("--up", String(1 - tilt));
      }
      next = requestAnimationFrame(draw);
    };
    next = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(next);
  }, []);

  return (
    <div className={`camp ${mood}`} ref={camp} aria-hidden="true">
      <div className="scene">
        <div className="air" />
        {ROWS.map(([depth, trees]) => (
          <div key={depth} className={`row ${depth}`}>
            {trees.map(([at, tall], i) => (
              <img key={at} src={(i * 7) % 5 < 2 ? cedar : pine} alt="" style={{ left: `calc(50% + ${at}vw)`, height: `${tall}vh` }} />
            ))}
          </div>
        ))}
        <div className="dark" />
      </div>
      <img className="fox" src={fox} alt="" />
      <div className="moth">
        <img src={moth} alt="" />
      </div>
    </div>
  );
}

// The fire's light on the book. Only its edges move with the flames: where the
// words are, the light holds still.
export function Glow({ mood }: { mood: Mood }) {
  const light = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (mood !== "full") return;
    let next = 0;
    const shine = () => {
      if (light.current) light.current.style.opacity = String(Math.min(1, 0.55 + (flickerAt(performance.now() / 1000) - 1) * 1.6 + hearth.gust * 0.12));
      next = requestAnimationFrame(shine);
    };
    shine();
    return () => cancelAnimationFrame(next);
  }, [mood]);
  return (
    <div className="glow" aria-hidden="true">
      <div ref={light} />
    </div>
  );
}

// The front of the cover, there only until the book is open.
export const Front = () => (
  <>
    <div className="cast" aria-hidden="true" />
    <div className="front" aria-hidden="true">
      <div className="label">
        <Engraving of="hemlock" side="top" />
        <p>
          Field <span>Recipes</span>
        </p>
        <div className="posy">
          <Engraving of="carrot" side="left" />
          <Engraving of="pepper" side="right" />
        </div>
      </div>
      <i className="strap" />
    </div>
  </>
);
