import { useLayoutEffect, useRef, type ClipboardEvent, type KeyboardEvent, type ReactNode } from "react";

type Props = { name: string; lines: string[]; numbered?: boolean; hint?: string; under?: (text: string) => ReactNode; onType: (lines: string[]) => void };

// A list to write in, a row to each line. Enter begins the next, Backspace at
// the start joins two, Alt and an arrow moves one, and a pasted list comes in
// as its own lines.
export function Lines({ name, lines, numbered = false, hint, under, onType }: Props) {
  const list = useRef<HTMLOListElement>(null);
  // Where to go on typing once the rows have changed.
  const next = useRef<{ row: number; at: number } | null>(null);
  const rows = lines.length > 0 ? lines : [""];

  const field = (row: number) => list.current?.querySelectorAll<HTMLTextAreaElement>(":scope > li > textarea")[row];
  const go = (row: number, at: number) => {
    const to = field(row);
    to?.focus();
    to?.setSelectionRange(at, at);
  };
  useLayoutEffect(() => {
    if (next.current) go(next.current.row, next.current.at);
    next.current = null;
  });
  const change = (lines: string[], row: number, at: number) => {
    next.current = { row, at };
    onType(lines);
  };
  const replaced = (row: number, count: number, ...by: string[]) => [...rows.slice(0, row), ...by, ...rows.slice(row + count)];

  const press = (event: KeyboardEvent<HTMLTextAreaElement>, row: number) => {
    const { selectionStart: from, selectionEnd: to, value } = event.currentTarget;
    const { key } = event;
    if (event.nativeEvent.isComposing) return;
    if (key === "Enter") change(replaced(row, 1, value.slice(0, from).trimEnd(), value.slice(to).trimStart()), row + 1, 0);
    else if (key === "Backspace" && from === 0 && to === 0 && row > 0) change(replaced(row - 1, 2, joined(rows[row - 1]!, value)), row - 1, rows[row - 1]!.length);
    else if (key === "Delete" && from === value.length && to === from && row < rows.length - 1) change(replaced(row, 2, joined(value, rows[row + 1]!)), row, from);
    else if (event.altKey && key === "ArrowUp" && row > 0) change(replaced(row - 1, 2, value, rows[row - 1]!), row - 1, from);
    else if (event.altKey && key === "ArrowDown" && row < rows.length - 1) change(replaced(row, 2, rows[row + 1]!, value), row + 1, from);
    else if (key === "ArrowUp" && from === 0 && to === 0 && row > 0) go(row - 1, rows[row - 1]!.length);
    else if (key === "ArrowDown" && from === value.length && row < rows.length - 1) go(row + 1, 0);
    else return;
    event.preventDefault();
  };
  const paste = (event: ClipboardEvent<HTMLTextAreaElement>, row: number) => {
    const pasted = event.clipboardData.getData("text/plain").split(/\r?\n/).map((line) => line.replace(/^\s*(?:[-*•▪]|\d+[.)])\s+/, "").trim()).filter(Boolean);
    if (pasted.length < 2) return;
    event.preventDefault();
    const { selectionStart: from, selectionEnd: to, value } = event.currentTarget;
    const [first, last] = [value.slice(0, from) + pasted[0]!, pasted.at(-1)!];
    change(replaced(row, 1, first, ...pasted.slice(1, -1), last + value.slice(to)), row + pasted.length - 1, last.length);
  };

  return (
    <ol className={numbered ? "rows numbered" : "rows"} ref={list}>
      {rows.map((text, row) => (
        <li key={row} className={!text.trim() ? "empty" : /:\s*$/.test(text) && !numbered ? "named" : undefined}>
          <textarea rows={1} aria-label={`${name}, line ${row + 1}`} placeholder={rows.length === 1 ? hint : undefined} value={text} onChange={(event) => onType(replaced(row, 1, event.target.value.replace(/\n/g, " ")))} onKeyDown={(event) => press(event, row)} onPaste={(event) => paste(event, row)} />
          {text.trim() && under?.(text)}
        </li>
      ))}
    </ol>
  );
}

const joined = (a: string, b: string) => (a && b ? `${a} ${b}` : a + b);
