import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { z } from "zod";

// Where the window was when it last closed, in window.json in the home folder.

export type Box = { x: number; y: number; width: number; height: number };
const place = z.object({ x: z.int(), y: z.int(), width: z.int().positive(), height: z.int().positive(), maximized: z.boolean() });
export type Place = z.infer<typeof place>;

const SIZE = { width: 1360, height: 900 };
// Enough of the window on a screen to take hold of its title bar.
const HOLD = { width: 160, height: 40 };

export function loadPlace(file: string): Place | null {
  try {
    return place.parse(JSON.parse(readFileSync(file, "utf8")));
  } catch {
    return null;
  }
}

// It closes whether or not this can be written.
export function savePlace(file: string, at: Place): void {
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify(at)}\n`);
  } catch (error) {
    console.warn("window.json was not saved", error);
  }
}

// The size and place to open at. With no place of its own, or one on a monitor
// that has gone, Windows centers it.
export function placeOn(saved: Place | null, screens: readonly Box[]): { width: number; height: number; x?: number; y?: number } {
  if (!saved) return SIZE;
  const { x, y, width, height } = saved;
  const held = screens.some((screen) => {
    const across = Math.min(x + width, screen.x + screen.width) - Math.max(x, screen.x);
    return across >= HOLD.width && y >= screen.y && y <= screen.y + screen.height - HOLD.height;
  });
  return held ? { x, y, width, height } : { width, height };
}
