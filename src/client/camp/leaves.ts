import { animate } from "motion";
import { hearth, isStacked, noMotion, stir } from "./hearth.ts";

// Turning a page. The leaf that lifts is a copy of the page cut into strips,
// each hinged on the one before, so that it bends. The page itself is the new
// one from the first moment: nothing waits for the leaf, and going quickly
// through the list sends several up at once.

const STRIPS = 7;
// Any more in the air at once are not worth drawing.
const MOST = 4;

type Flight = { nodes: HTMLElement[]; stop: () => void };
export type Turning = { leaf: HTMLElement; scroll: number; back: boolean };

// A copy only to look at: nothing in it answers, and no radio button in it
// takes the mark off a real one.
function copyOf(page: HTMLElement): HTMLElement {
  const copy = page.cloneNode(true) as HTMLElement;
  for (const named of copy.querySelectorAll("[id], [name], [for]")) for (const name of ["id", "name", "for"]) named.removeAttribute(name);
  copy.removeAttribute("aria-busy");
  copy.classList.add("copy");
  return copy;
}

const part = (name: string): HTMLElement => {
  const node = document.createElement("div");
  node.className = name;
  return node;
};

export class Leaves {
  #flying: Flight[] = [];

  // Taken before the page changes.
  take(page: HTMLElement, back: boolean): Turning | null {
    if (noMotion() || isStacked() || hearth.opening) return null;
    return { leaf: copyOf(page), scroll: page.scrollTop, back };
  }

  // Once it has. Forwards the old page lifts away; backwards the one before it
  // comes down on top of the old.
  turn({ leaf, scroll, back }: Turning, page: HTMLElement, room: HTMLElement): void {
    const last = this.#flying.at(-1);
    if (last && last.nodes.length > 1 !== back) this.clear();
    while (this.#flying.length >= MOST) this.#flying[0]!.stop();

    const shade = part("shade");
    const sheet = this.#sheet(back ? copyOf(page) : leaf, page.clientWidth + (page.offsetWidth - page.clientWidth));
    const nodes = back ? [leaf, shade, sheet.node] : [sheet.node];
    if (back) {
      room.append(leaf, shade, sheet.node);
      leaf.scrollTop = scroll;
    } else {
      room.prepend(sheet.node);
      for (const copy of sheet.copies) copy.scrollTop = scroll;
    }
    sheet.bend(back ? 1 : 0);
    stir(0.3);

    const show = (up: number) => {
      // It cannot go through the page under it: a spring past 0 is a small hop.
      const lifted = Math.abs(up);
      sheet.bend(lifted);
      shade.style.opacity = String(0.4 * (1 - lifted));
    };
    const motion = back ? animate(1, 0, { type: "spring", duration: 0.42, bounce: 0.3, onUpdate: show }) : animate(0, 1, { duration: 0.36, ease: [0.45, 0.05, 0.4, 1], onUpdate: show });
    const flight: Flight = {
      nodes,
      stop: () => {
        motion.stop();
        for (const node of nodes) node.remove();
        this.#flying = this.#flying.filter((each) => each !== flight);
      },
    };
    this.#flying.push(flight);
    void motion.then(flight.stop);
  }

  // The graphics card builds what a bent leaf needs the first time it draws one,
  // which took a third of a second in the middle of the first turn. This draws
  // one early, in a room that cannot be seen.
  warm(page: HTMLElement, room: HTMLElement): void {
    const copy = copyOf(page);
    copy.style.clipPath = "";
    const sheet = this.#sheet(copy, page.offsetWidth);
    sheet.bend(0.5);
    room.append(sheet.node);
  }

  clear(): void {
    for (const flight of this.#flying) flight.stop();
  }

  #sheet(page: HTMLElement, width: number) {
    const wide = Math.ceil(width / STRIPS);
    const node = part("leaf");
    const strips: HTMLElement[] = [];
    const shades: [HTMLElement, HTMLElement][] = [];
    const backs: [HTMLElement, HTMLElement][] = [];
    const copies: HTMLElement[] = [];
    let on = node;
    for (let i = 0; i < STRIPS; i++) {
      const strip = part("strip");
      strip.style.left = i === 0 ? "0" : `${wide}px`;
      // A pixel over its neighbour, or the joints show.
      strip.style.width = `${wide + (i < STRIPS - 1 ? 1 : 0)}px`;
      const front = part("front-side");
      const copy = i === STRIPS - 1 ? page : (page.cloneNode(true) as HTMLElement);
      copy.style.width = `${width}px`;
      copy.style.left = `${-i * wide}px`;
      const shade: [HTMLElement, HTMLElement] = [part("dusk"), part("dusk far-edge")];
      front.append(copy, ...shade);
      const back = part("back-side");
      const under: [HTMLElement, HTMLElement] = [part("dusk"), part("dusk far-edge")];
      back.append(...under);
      strip.append(front, back);
      on.append(strip);
      on = strip;
      strips.push(strip);
      shades.push(shade);
      backs.push(under);
      copies.push(copy);
    }
    // 0 lies flat and 1 stands on its edge at the spine, where it cannot be
    // seen. The far edge leads, and curls over on the way.
    const bend = (up: number) => {
      const angles = strips.map((_, i) => {
        const out = i / (STRIPS - 1);
        const along = Math.min(1, Math.max(0, up * 1.55 - 0.55 * (1 - out)));
        return 90 * along * along * (3 - 2 * along) + 38 * out * Math.sin(Math.PI * Math.min(1, up));
      });
      // The blank side is darkest where it is nearly edge on.
      const front = (angle: number) => String(Math.min(0.5, (angle / 90) * 0.42));
      const back = (angle: number) => String(0.04 + 0.24 * (1 - Math.abs(Math.cos((angle * Math.PI) / 180))));
      strips.forEach((strip, i) => {
        const [before, angle, after] = [angles[i - 1] ?? 0, angles[i]!, angles[i + 1] ?? angles[i]!];
        strip.style.transform = `rotateY(${before - angle}deg)`;
        for (const [[near, far], shade] of [[shades[i]!, front], [backs[i]!, back]] as const) {
          near.style.opacity = shade((before + angle) / 2);
          far.style.opacity = shade((angle + after) / 2);
        }
      });
    };
    return { node, copies, bend };
  }
}
