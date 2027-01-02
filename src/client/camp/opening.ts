import { animate, type AnimationPlaybackControlsWithThen } from "motion";
import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { hearth, isStacked, noMotion, stir } from "./hearth.ts";
import { Leaves } from "./leaves.ts";

// The notebook lands by the fire, its elastic comes off and it opens. Any key
// or click goes straight to the end.

// How long to wait for the first picture of the camp, and how long to keep the
// book shut while the recipes are read.
const SCENE_MS = 1200;
const READ_MS = 2500;
// Frames for the first leaf to be drawn in, behind the cover.
const WARM_FRAMES = 8;

const frame = () => new Promise((done) => requestAnimationFrame(done));

export function useOpening(ready: boolean): RefObject<HTMLDivElement | null> {
  const book = useRef<HTMLDivElement>(null);
  const read = useRef(ready);
  useEffect(() => {
    read.current = ready;
  }, [ready]);

  useLayoutEffect(() => {
    const at = book.current;
    if (!at || noMotion() || isStacked()) return;
    const find = (name: string) => at.querySelector<HTMLElement>(name)!;
    const [cover, page, front, strap, cast] = [find(".cover"), find(".page"), find(".front"), find(".strap"), find(".cast")];
    const playing = new Set<AnimationPlaybackControlsWithThen>();
    let [hurried, over] = [false, false];

    // Shut, the book is as wide as a pocket notebook; the page is wider.
    const narrow = Math.min(page.offsetWidth, page.offsetHeight * 0.7);
    const spine = page.offsetLeft;
    const middle = at.offsetWidth / 2 - spine - narrow / 2;
    // 0 shut and 1 open, for what changes size on the way.
    const spread = (open: number) => {
      const hidden = (page.offsetWidth - narrow) * (1 - Math.min(1, open));
      page.style.clipPath = `inset(-12px ${hidden}px -12px 0)`;
      at.style.translate = `${middle * (1 - open)}px 0`;
      cast.style.right = `${hidden}px`;
      cast.style.left = `${(spine - cover.offsetLeft) * (1 - Math.min(1, open))}px`;
    };
    const play = (motion: AnimationPlaybackControlsWithThen) => {
      playing.add(motion);
      if (hurried) motion.complete();
      return motion.then(() => playing.delete(motion));
    };
    const until = async (done: () => boolean, most: number) => {
      const from = performance.now();
      while (!done() && !hurried && !over && performance.now() - from < most) await frame();
    };
    const clean = () => {
      for (const motion of playing) motion.stop();
      for (const node of [at, cover, page, front, strap, cast]) node.removeAttribute("style");
      at.classList.remove("opening");
      hearth.opening = false;
      hearth.tilt = 1;
    };
    const hurry = () => {
      hurried = true;
      for (const motion of playing) motion.complete();
    };

    const run = async () => {
      await until(() => hearth.lit, SCENE_MS);
      if (over) return;
      at.style.visibility = "";
      // It falls: slow to leave the hand, fast at the table.
      void play(animate(0, 1, { type: "spring", duration: 0.95, bounce: 0.12, onUpdate: (tilt) => (hearth.tilt = tilt) }));
      await play(animate(at, { y: [-at.offsetHeight * 1.05, 0], rotate: [-11, -2.5], scale: [1.3, 1] }, { duration: 0.36, ease: [0.5, 0, 0.9, 0.6] }));
      if (over) return;
      stir(1);
      await play(animate(at, { scaleX: [1.035, 1], scaleY: [0.95, 1] }, { type: "spring", duration: 0.34, bounce: 0.55 }));
      await until(() => read.current, READ_MS);
      if (over) return;
      const behind = document.createElement("div");
      behind.className = "leaves behind";
      behind.style.width = `${narrow - 24}px`;
      at.append(behind);
      new Leaves().warm(page, behind);
      let frames = 0;
      await until(() => frames++ > WARM_FRAMES, READ_MS);
      behind.remove();
      if (over) return;
      // The elastic stretches before it lets go.
      await play(animate(strap, { x: [0, 16], scaleX: [1, 0.7] }, { duration: 0.11, ease: "easeOut" }));
      void play(animate(strap, { x: 420, y: -60, rotate: 38, opacity: 0 }, { duration: 0.24, ease: "easeIn" }));
      if (over) return;
      void play(animate(at, { rotate: 0 }, { type: "spring", duration: 0.5, bounce: 0.3 }));
      const wide = play(animate(0, 1, { type: "spring", duration: 0.62, bounce: 0.14, onUpdate: spread }));
      // Edge on, the front of the cover changes places with the inside of it.
      await play(animate(front, { rotateY: [0, -90] }, { duration: 0.2, ease: [0.5, 0, 0.9, 0.7] }));
      if (over) return;
      front.style.visibility = "hidden";
      cover.style.visibility = "";
      await Promise.all([wide, play(animate(cover, { rotateY: [90, 0] }, { type: "spring", duration: 0.55, bounce: 0.3 }))]);
      if (!over) clean();
    };

    at.classList.add("opening");
    at.style.visibility = "hidden";
    cover.style.visibility = "hidden";
    hearth.opening = true;
    hearth.tilt = 0;
    spread(0);
    addEventListener("keydown", hurry);
    addEventListener("pointerdown", hurry);
    void run();
    return () => {
      over = true;
      removeEventListener("keydown", hurry);
      removeEventListener("pointerdown", hurry);
      clean();
    };
  }, []);
  return book;
}
