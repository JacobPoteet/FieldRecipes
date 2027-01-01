import { execFile, spawn } from "node:child_process";
import { homedir } from "node:os";

// Running another program's command line tool: Day One's (dayone.ts) and
// Claude Code (claude.ts). Taken from Marquee's program.ts.

export type Ran = { error: (Error & { code?: unknown; killed?: boolean }) | null; stdout: string; stderr: string };
export type Options = { input?: string; timeout?: number; cwd?: string };
export type Env = Record<string, string | undefined>;

// What any such tool needs to find its files and the network. Nothing else
// goes along unless it is named in `also`.
const PASSED = /^(path|pathext|home|user|username|userprofile|appdata|localappdata|programdata|systemroot|systemdrive|windir|comspec|temp|tmp|tmpdir|lang|lc_.*|xdg_.*|dbus_session_bus_address|(https?|all|no)_proxy|ssl_cert_.*)$/i;

export function passEnv(env: Env, also: RegExp): Env {
  return Object.fromEntries(Object.entries(env).filter(([name]) => PASSED.test(name) || also.test(name)));
}

// The program may be a script, such as the stand-ins the tests use.
const isScript = (program: string) => /\.[cm]?[jt]s$/.test(program);
const runs = (program: string, args: string[]): [string, string[]] => (isScript(program) ? [process.execPath, [program, ...args]] : [program, args]);
const envOf = (program: string, env: Env): NodeJS.ProcessEnv => (isScript(program) ? { ...env, ELECTRON_RUN_AS_NODE: "1" } : env) as NodeJS.ProcessEnv;

// A tool's version, when it gives one. Never more than digits and dots.
export async function versionOf(program: string | null, env: Env): Promise<string | null> {
  if (!program) return null;
  const { stdout } = await launch(program, ["--version"], env, { timeout: 10_000 });
  return /\b\d+\.\d+\.\d+\b/.exec(stdout)?.[0] ?? null;
}

// Always answers. What went wrong is the caller's to put into words.
export function launch(program: string, args: string[], env: Env, { input, timeout, cwd }: Options): Promise<Ran> {
  return new Promise((resolve) => {
    const child = execFile(...runs(program, args), { env: envOf(program, env), timeout, cwd, windowsHide: true, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => resolve({ error, stdout, stderr }));
    // A program that stops before it reads breaks the pipe; its exit says why.
    child.stdin?.on("error", () => undefined);
    child.stdin?.end(input ?? "");
  });
}

// Has Windows open a terminal of its own and run a program in it. The window
// stays once the program ends, so what it said can be read. False where Field Recipes
// knows no terminal to open.
export function openTerminal(title: string, program: string, args: string[], env: Env): Promise<boolean> {
  if (process.platform !== "win32") return Promise.resolve(false);
  const [file, rest] = runs(program, args);
  const line = `/d /s /c "start "${title}" cmd /d /s /k "${[file, ...rest].map((part) => `"${part}"`).join(" ")}""`;
  return new Promise((resolve) => {
    const child = spawn(env.ComSpec ?? env.COMSPEC ?? "cmd.exe", [line], { env: envOf(program, env), cwd: homedir(), windowsVerbatimArguments: true, windowsHide: true, stdio: "ignore" });
    child.on("error", () => resolve(false));
    child.on("exit", (code) => resolve(code === 0));
  });
}
