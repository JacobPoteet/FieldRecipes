import type { Line, Run } from "../shared/recipe.ts";

// A Day One entry's words as lines. Entries come two ways: the apps write rich
// text, a list of runs in which a line break ends a line, and the command line
// tool writes Markdown. Photos are counted beside the entry, and whatever else
// is in there is left out. Taken from Marquee's entry-text.ts.

export type Block = { kind: "text" | "heading" | "item" | "rule"; line: Line };

type Loose = Record<string, unknown>;
const isObject = (value: unknown): value is Loose => typeof value === "object" && value !== null && !Array.isArray(value);

// Rich text wins when it holds anything, as it does in Day One's own apps.
export function blocksOf(entry: { body?: unknown; richTextJSON?: unknown }): Block[] {
  const nodes = nodesOf(entry.richTextJSON);
  const blocks = nodes.length > 0 ? fromRich(nodes) : fromMarkdown(typeof entry.body === "string" ? entry.body : "");
  return blocks.filter(({ kind, line }) => kind === "rule" || line.some((run) => run.text.trim()));
}

function nodesOf(rich: unknown): Loose[] {
  let doc = rich;
  if (typeof doc === "string") {
    try {
      doc = JSON.parse(doc);
    } catch {
      return [];
    }
  }
  if (!isObject(doc)) return [];
  const nodes = doc.nodes ?? doc.contents;
  return Array.isArray(nodes) ? nodes.filter(isObject) : [];
}

function fromRich(nodes: readonly Loose[]): Block[] {
  const blocks: Block[] = [];
  let line: Line = [];
  let style: Loose | null = null;
  const end = () => {
    if (line.length > 0) blocks.push({ kind: kindOf(style ?? {}), line });
    line = [];
    style = null;
  };
  for (const node of nodes) {
    if (typeof node.text === "string") {
      const attributes = isObject(node.attributes) ? node.attributes : {};
      node.text.split("\n").forEach((text, i) => {
        if (i > 0) end();
        // The first run of a line says what the line is.
        if (text && style === null) style = isObject(attributes.line) ? attributes.line : {};
        if (text) line.push(runOf(text, attributes.bold === true, attributes.italic === true));
      });
      continue;
    }
    if (!Array.isArray(node.embeddedObjects)) continue;
    end();
    for (const object of node.embeddedObjects) if (isObject(object) && /^horizontal(LineRule|RuleLine)$/.test(String(object.type))) blocks.push({ kind: "rule", line: [] });
  }
  end();
  return blocks;
}

function kindOf(style: Loose): Block["kind"] {
  if (typeof style.header === "number" && style.header > 0) return "heading";
  return typeof style.listStyle === "string" && style.listStyle !== "none" ? "item" : "text";
}

const runOf = (text: string, bold: boolean, italic: boolean): Run => ({ text, ...(bold && { bold: true as const }), ...(italic && { italic: true as const }) });

function fromMarkdown(body: string): Block[] {
  return body.replace(/\r\n?/g, "\n").split("\n").map((raw) => {
    const line = raw.replace(/!\[[^\]]*\]\([^)]*\)/g, "").trim();
    if (/^([-*_])(\s*\1){2,}$/.test(line)) return { kind: "rule", line: [] };
    const heading = /^#{1,6}\s+(.*?)\s*#*$/.exec(line);
    if (heading) return { kind: "heading", line: runsOf(heading[1]!) };
    const item = /^(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?(.*)$/.exec(line);
    if (item) return { kind: "item", line: runsOf(item[1]!) };
    return { kind: "text", line: runsOf(line) };
  });
}

const INLINE = /\\([!-/:-@[-`{-~])|\*\*(.+?)\*\*|(?<![\p{L}\p{N}])__(.+?)__(?![\p{L}\p{N}])|\*(?!\s)(.+?)(?<![\s\\])\*|(?<![\p{L}\p{N}])_(?!\s)(.+?)(?<![\s\\])_(?![\p{L}\p{N}])|\[([^\]]+)\]\([^)]*\)|&nbsp;/gu;

function runsOf(text: string, bold = false, italic = false): Line {
  const runs: Line = [];
  const add = (words: string) => {
    const last = runs.at(-1);
    if (!words) return;
    if (last && !last.bold === !bold && !last.italic === !italic) last.text += words;
    else runs.push(runOf(words, bold, italic));
  };
  let at = 0;
  for (const match of text.matchAll(INLINE)) {
    add(text.slice(at, match.index));
    at = match.index + match[0].length;
    const [, escaped, stars, lines, star, line, link] = match;
    if (escaped) add(escaped);
    else if (stars ?? lines) runs.push(...runsOf((stars ?? lines)!, true, italic));
    else if (star ?? line) runs.push(...runsOf((star ?? line)!, bold, true));
    else if (link) runs.push(...runsOf(link, bold, italic));
    else add(" ");
  }
  add(text.slice(at));
  return runs;
}
