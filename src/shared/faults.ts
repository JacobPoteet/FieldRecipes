// Which errors are the app's own or a tool's, and what may be said of one.
// src/client/faults.ts reports, src/server/faults.ts groups and files. The same
// pattern runs in Marquee and Lunch Special.

// How the app came by an error, and what it meant for him.
export const EFFECT = {
  page: "The page failed, and showed a button to open it again",
  script: "An error nothing caught; the page stayed up",
  action: "Something he pressed failed",
  route: "The server answered 500",
  app: "An error in the app that nothing caught",
  window: "The window's page crashed, and loaded again",
  snapshot: "A snapshot of the recipes could not be saved",
  tool: "A program the app depends on did not do its part",
} as const;
export type FaultKind = keyof typeof EFFECT;

export const PAGE_KINDS = ["page", "script", "action"] as const;
export type FaultReport = { kind: (typeof PAGE_KINDS)[number]; name: string; message: string; stack: string };

// How a tool let the app down, and how many sightings it takes to file it. An
// answer in a new shape is a new version of the tool, and stays broken. The
// rest also happen on a slow day.
export const TROUBLE = {
  "unknown answer": 1,
  "unexpected error": 2,
  "no answer in time": 3,
  "incomplete answer": 3,
  "recipes left out of the sync": 2,
} as const;
export type Trouble = keyof typeof TROUBLE;
// `command` is the app's own word for what it asked, and never an argument.
export type Broke = { tool: "Day One" | "Claude Code"; command: string; trouble: Trouble; detail: string };

// Names a page may put on an error. Any other reads as Error.
const NAMES = new Set(["Error", "TypeError", "RangeError", "ReferenceError", "SyntaxError", "URIError", "AggregateError", "InvalidStateError", "QuotaExceededError", "SecurityError", "NotSupportedError", "DataCloneError", "NotFoundError", "OperationError"]);
export const knownName = (name: string): string => (NAMES.has(name) ? name : "Error");

// A closed page, or the browser's own rules.
const NOT_OURS_NAMES = new Set(["AbortError", "TimeoutError", "NotAllowedError", "NetworkError"]);
const NOT_OURS = /^script error\.?$|resizeobserver loop|failed to fetch|load failed|networkerror/i;
const OUR_FRAME = /\/(?:assets\/[\w.-]+\.js|src\/[\w./-]+\.tsx?|[\w-]+\.tsx?)/;

// Whether a page should report this. One off `window` must name a file of ours,
// since a browser's extensions raise theirs there.
export function worthReporting({ name, message, stack }: { name: string; message: string; stack: string }, caught: boolean): boolean {
  if (NOT_OURS_NAMES.has(name) || NOT_OURS.test(message.trim()) || /-extension:/.test(stack)) return false;
  return caught || OUR_FRAME.test(stack);
}

// A message without the text JSON.parse choked on, which may be a recipe.
export const cleanMessage = (message: string): string =>
  message
    .replace(/"[\s\S]*" is not valid JSON/, "(text) is not valid JSON")
    .replace(/\b(https?:\/\/[^\s)?#]*)[?#][^\s)]*/gi, "$1")
    .slice(0, 500);

// The part of a message that stays the same between builds: no addresses,
// counts or minified names. React's numbered errors keep their number.
const WORDS = new Set(["a", "an", "as", "at", "be", "by", "if", "in", "is", "it", "no", "of", "on", "or", "to"]);
export const shapeOf = (message: string): string =>
  message
    .replace(/\b[a-z]+:\/\/\S+/gi, "URL")
    .replace(/(?<![#\w])\d+/g, "N")
    .replace(/(?<![\w$])[A-Za-z_$][\w$]?(?![\w$])/g, (word) => (word === "N" || WORDS.has(word) ? word : "_"))
    .replace(/\s+/g, " ")
    .trim();

// The lines of a stack that name a place, with no query after the file.
export const framesOf = (stack: string): string[] =>
  stack
    .split("\n")
    .map((line) => line.trim().replace(/\?[^:\s)]*/g, ""))
    .filter((line) => /:\d+:\d+\)?$/.test(line))
    .slice(0, 15);
