import { app, BrowserWindow, dialog, Menu, screen, session, shell } from "electron";
import { join, resolve } from "node:path";
import { faultsIn, start } from "../server/serve.ts";
import { loadPlace, placeOn, savePlace } from "./place.ts";

// The Windows app: the server in this process, on a port of its own that only
// this PC can reach, and the notebook in a window. Bundled to
// dist/desktop/main.mjs with the server inside.

const APP_ID = "io.github.jacobpoteet.field-recipes";

// Which journal, and what Claude found: %APPDATA%\FieldRecipes, or
// FIELD_RECIPES_HOME. Electron's own caches go in its app\ subfolder.
const home = process.env.FIELD_RECIPES_HOME ? resolve(process.env.FIELD_RECIPES_HOME) : join(app.getPath("appData"), "FieldRecipes");
app.setPath("userData", join(home, "app"));
// Windows keeps one icon per ID, and a run from a checkout has Electron's.
app.setAppUserModelId(app.isPackaged ? APP_ID : `${APP_ID}.dev`);

const faults = faultsIn(home);
// Electron's own answer to the first is this box, which a listener takes the
// place of. It only warns about the second, in a console nobody sees.
process.on("uncaughtException", (error) => {
  void faults.note({ kind: "app", error });
  dialog.showErrorBox("Field Recipes hit a problem", error.message);
});
process.on("unhandledRejection", (reason) => {
  if (reason instanceof Error) void faults.note({ kind: "app", error: reason });
});

let window: BrowserWindow | null = null;

// Not a top-level await: Electron fires `ready` only after the main module has
// finished loading.
if (!app.requestSingleInstanceLock()) app.exit(0);
else void app.whenReady().then(run);

async function run(): Promise<void> {
  Menu.setApplicationMenu(null);
  // The page asks leave for one thing: keeping the screen on while he cooks.
  session.defaultSession.setPermissionRequestHandler((_page, permission, answer) => answer((permission as string) === "screen-wake-lock"));

  let url: string;
  try {
    ({ url } = await start({ home, port: 0, faults }));
  } catch (error) {
    if (error instanceof Error) await faults.note({ kind: "app", error });
    dialog.showErrorBox("Field Recipes could not start", error instanceof Error ? error.message : String(error));
    return app.quit();
  }

  const file = join(home, "window.json");
  const saved = loadPlace(file);
  window = new BrowserWindow({
    ...placeOn(saved, screen.getAllDisplays().map((display) => display.workArea)),
    minWidth: 480,
    minHeight: 480,
    show: false,
    title: "Field Recipes",
    backgroundColor: "#39443c",
    icon: join(app.getAppPath(), "desktop", "icon.png"),
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  const win = window;
  win.once("ready-to-show", () => {
    if (saved?.maximized) win.maximize();
    win.show();
  });
  // Its size before it filled the screen, so that it has one to go back to.
  win.on("close", () => savePlace(file, { ...win.getNormalBounds(), maximized: win.isMaximized() }));
  win.on("closed", () => {
    window = null;
  });

  // A crashed page loads again instead of leaving a blank window.
  win.webContents.on("render-process-gone", (_event, { reason }) => {
    if (reason === "clean-exit") return;
    if (reason !== "killed") void faults.note({ kind: "window", error: { name: "PageGone", message: `The page went away: ${reason}` } });
    setTimeout(() => !win.isDestroyed() && win.webContents.reload(), 1000);
  });

  // The window never leaves the notebook. A web link opens in the browser.
  const follow = (target: string) => {
    if (/^https?:/.test(target) && !target.startsWith(url)) void shell.openExternal(target);
  };
  win.webContents.setWindowOpenHandler(({ url: target }) => {
    follow(target);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, target) => {
    if (target.startsWith(url)) return;
    event.preventDefault();
    follow(target);
  });

  win.webContents.on("before-input-event", (event, { type, key }) => {
    if (type !== "keyDown" || !["F5", "F11", "F12"].includes(key)) return;
    event.preventDefault();
    if (key === "F5") win.webContents.reload();
    if (key === "F11") win.setFullScreen(!win.isFullScreen());
    if (key === "F12") win.webContents.toggleDevTools();
  });
  await win.loadURL(url);
}

app.on("second-instance", () => {
  if (window?.isMinimized()) window.restore();
  window?.focus();
});
// A moment for the server, in this process, to save what was typed last.
app.on("window-all-closed", () => setTimeout(() => app.quit(), 400));
