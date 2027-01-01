import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { cleanMessage, worthReporting, type Broke } from "../shared/faults.ts";
import { createApp } from "./app.ts";
import { Claude, ClaudeError, type Run as ClaudeRun } from "./claude.ts";
import { DayOne, DayOneError, type Run } from "./dayone.ts";
import { bodyOf, cameBack, Faults, MAX_ISSUES_A_DAY, titleOf, type Sighting } from "./faults.ts";
import { Shelves } from "./shelf.ts";

const HOUR = 60 * 60_000;
const BUILT = "2027-01-01T10:00:00.000Z";
let home: string;
beforeEach(() => void (home = mkdtempSync(join(tmpdir(), "field-recipes-faults-"))));
afterEach(() => rmSync(home, { recursive: true, force: true }));

function github(issue: Record<string, unknown> = {}) {
  const calls: { method: string; body: Record<string, unknown> | undefined }[] = [];
  const state: Record<string, unknown> = { number: 7, state: "open", body: "", ...issue };
  const send = (async (_url: string, init: RequestInit) => {
    const body = init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined;
    calls.push({ method: init.method!, body });
    if (init.method !== "GET") Object.assign(state, body);
    return new Response(JSON.stringify(state));
  }) as unknown as typeof fetch;
  return { calls, send };
}

function start({ token = "token" as string | null, built = BUILT as string | null } = {}) {
  const clock = { now: Date.parse("2027-01-02T12:00:00Z") };
  const hub = github();
  const faults = new Faults({ path: join(home, "faults.json"), version: "0.1.0", built, token: () => token, versionOf: async () => "0.24.0", now: () => clock.now, send: hub.send });
  return { faults, clock, hub };
}
const slip = (message = "x is undefined", at = "src/server/shelf.ts"): Sighting => ({ kind: "route", error: { name: "TypeError", message, stack: `TypeError\n    at read (file:///C:/Users/someone/FieldRecipes/${at}:12:5)` } });
const broken = (trouble: Broke["trouble"] = "unknown answer"): Sighting => ({ kind: "tool", error: new Error("words for the page"), broke: { tool: "Day One", command: "list entries", trouble, detail: "items.0.id: expected string" } });
const only = (faults: Faults) => [...faults.entries][0]!;
const caught = (work: Promise<unknown>) => work.then(() => null, (error: unknown) => error);

describe("the app's own errors", () => {
  test("make one issue a bug, with no message and no folder of his", async () => {
    const { faults, clock, hub } = start();
    await faults.note(slip("Grandma's pierogi is undefined"));
    await faults.note(slip("Grandma's pierogi is undefined"));
    expect(only(faults)[1].count).toBe(1);
    expect(hub.calls).toHaveLength(1);
    expect(JSON.stringify(hub.calls[0]!.body)).not.toMatch(/pierogi|someone/);
    expect(hub.calls[0]!.body).toMatchObject({ labels: ["bug", "auto-report"], title: expect.stringContaining("TypeError in src/server/shelf.ts") as string });
    clock.now += 2 * HOUR;
    await faults.note(slip("Grandma's pierogi is undefined"));
    expect(hub.calls.map(({ method }) => method)).toEqual(["POST", "GET", "PATCH"]);
    expect(readFileSync(join(home, "faults.json"), "utf8")).not.toContain("someone");
  });

  test("stay on this PC with no token, or outside a build", async () => {
    for (const options of [{ token: null }, { built: null }]) {
      const { faults, hub } = start(options);
      await faults.note(slip());
      expect(hub.calls).toEqual([]);
      expect(faults.entries.size).toBe(1);
    }
  });

  test("open only so many issues a day, and a closed one only for a newer build", async () => {
    const { faults, hub } = start();
    for (let i = 0; i <= MAX_ISSUES_A_DAY; i++) await faults.note(slip("x", `src/server/w${i}.ts`));
    expect(hub.calls).toHaveLength(MAX_ISSUES_A_DAY);
    const issue = { state: "closed", state_reason: "completed", closed_at: "2027-01-01T12:00:00Z" };
    expect([BUILT, "2027-01-03T00:00:00Z"].map((built) => cameBack(issue, built))).toEqual([false, true]);
  });

  test("are not an extension's, and hold none of the text that would not parse", () => {
    expect(worthReporting({ name: "TypeError", message: "x", stack: "at a (chrome-extension://abc/a.js:1:2)" }, true)).toBe(false);
    expect(cleanMessage(`Unexpected token 'G', "Grandma's pierogi" is not valid JSON`)).not.toContain("pierogi");
  });
});

describe("a tool that lets the app down", () => {
  test("is filed at once when its answer has a new shape, with its version", async () => {
    const { faults, hub } = start();
    await faults.note(broken());
    const [id, seen] = only(faults);
    expect(hub.calls).toHaveLength(1);
    expect(titleOf(id, seen)).toBe(`[Auto] Day One, list entries: unknown answer (${id})`);
    expect(bodyOf(id, seen)).toContain("Day One 0.24.0");
    expect(bodyOf(id, seen)).not.toContain("items.0.id");
    expect(seen.message).toBe("items.0.id: expected string");
  });

  test("gets a few slow days first", async () => {
    const { faults, clock, hub } = start();
    for (const calls of [0, 0, 1]) {
      await faults.note(broken("no answer in time"));
      clock.now += 2 * HOUR;
      expect(hub.calls).toHaveLength(calls);
    }
  });

  const dayone = (answer: string) => new DayOne((async () => answer) as Run, 1);
  test("is Day One in a new shape, and never what he can put right", async () => {
    const shape = (await caught(dayone(`{"items":[{"id":5,"name":"Secret diary"}]}`).journals())) as DayOneError;
    expect(shape.broke).toMatchObject({ tool: "Day One", command: "list journals", trouble: "unknown answer" });
    expect(shape.broke!.detail).toContain("items.0.id");
    expect(shape.broke!.detail).not.toContain("diary");
    expect(((await caught(dayone("<html>").journals())) as DayOneError).broke?.detail).toBe("The answer is not JSON");
    expect(((await caught(dayone(`{"items":[]}`).journals())) as DayOneError).broke).toBeNull();
    const offline = JSON.stringify({ locked: false, resources: [{ resource: "entries:recipes", status: "error" }] });
    expect(((await caught(dayone(offline).sync("recipes"))) as DayOneError).broke).toBeNull();
    const skipped = JSON.stringify({ resources: [{ resource: "entries:diary", status: "success" }, { resource: "entries:recipes", status: "error" }] });
    expect(((await caught(dayone(skipped).sync("recipes"))) as DayOneError).broke?.trouble).toBe("recipes left out of the sync");
  });

  test("is Claude Code in a new shape, and never a sign-in or a limit", async () => {
    const recipe = { groups: [], steps: [], notes: [], title: "x" } as unknown as Parameters<Claude["check"]>[0];
    const ask = async (stdout: string, error: Error | null = null) => ((await caught(new Claude((async () => ({ error, stdout, stderr: "" })) as ClaudeRun).check(recipe))) as ClaudeError).broke?.trouble ?? null;
    expect(await ask(`{"type":"new"}`)).toBe("unknown answer");
    expect(await ask(`{"is_error":false,"structured_output":{}}`)).toBe("incomplete answer");
    expect(await ask(`{"is_error":true,"result":"Please log in"}`)).toBeNull();
    expect(await ask(`{"is_error":true,"result":"You hit your usage limit"}`)).toBeNull();
    expect(await ask(`{"is_error":true,"result":"Internal error"}`)).toBe("unexpected error");
  });

  test("is heard of through the page, and when the page is told nothing", async () => {
    const { faults } = start({ token: null });
    const quiet: unknown[] = [];
    const answers: Record<string, string> = { "list journals": `{"items":[{"id":"recipes","name":"Recipes"}]}`, "list entries": `{"items":[]}`, "outbox list": `{"queue":[]}`, sync: "{}", "outbox retry": "{}" };
    const shelves = new Shelves({ home, dayone: new DayOne((async (args: string[]) => answers[args.slice(0, args[0] === "sync" ? 1 : 2).join(" ")]!) as Run, 1), onFault: (_kind, error) => quiet.push(error) });
    const app = createApp(shelves, null, faults);
    const ask = (path: string, body?: unknown) => app.request(path, { headers: { host: "127.0.0.1:3100" }, ...(body === undefined ? {} : { method: "POST", body: JSON.stringify(body) }) });
    expect((await ask("/api/shelf")).status).toBe(200);
    expect((quiet[0] as DayOneError).broke?.command).toBe("outbox list");
    expect((await ask("/api/sync", {})).status).toBe(502);
    expect((await ask("/api/faults", { kind: "page", name: "TypeError", message: "x", stack: "" })).status).toBe(204);
    expect((await ask("/api/faults", { kind: "tool", name: "TypeError", message: "x", stack: "" })).status).toBe(400);
    await faults.catchUp();
    expect([...faults.entries.values()].map(({ name }) => name)).toEqual(["outbox list: unknown answer", "TypeError"]);
  });
});
