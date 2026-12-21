// Vasishta on the desktop: the web face, unchanged, filling one window. On a
// Mac the window has no title bar — the traffic lights float over the head of
// the rail — and every page gets a thin layer of the desktop's own CSS: the
// system's font (the mono face kept for code and data), room under the
// traffic lights at the top of the rail, and the rail as the window's handle.
// The frontend knows it is here only when packaged: scripts/stage.js builds it
// without Lock and Log out, since the app signs its one user in itself.
//
// The window holds the web face's origin and nothing else: a link elsewhere
// opens in the system browser; a popup the page opens on its own origin (the
// OAuth grant) becomes a child window that may roam the provider's pages and
// land back home with the session's cookies.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { BrowserWindow, Menu, app, clipboard, ipcMain, nativeImage, screen, session, shell } from "electron";
import { failure, progress } from "./progress.js";
import { choices, objection } from "./providers.js";
import { LOCAL, startWeb, stopHeldDev, stopWeb, webSteps } from "./server.js";
import { keepModel, modelChosen } from "./settings.js";

const HERE = import.meta.dirname;
const MAC = process.platform === "darwin";
// The web face's canvas (frontend/src/app/globals.css), so no flash shows.
const CANVAS = "#121317";
// The band at the head of the rail the traffic lights sit in.
const LIGHTS = 36;
// The room at the left of the desktop's top bar the traffic lights sit in.
const LIGHTS_WIDE = 76;
// Paths not worth reopening on the next launch: one mints a fresh session.
const TRANSIENT = ["/chat/new", "/login", "/setup"];
const PERMITTED = new Set(["media", "clipboard-read", "clipboard-sanitized-write", "fullscreen", "notifications"]);

// The web face reads every face through --font-stack; the desktop points it at
// the system's font, and --font-mono at the system's mono face, so nothing the
// web face loads (Geist Mono) shows here — code, ids and data stay mono, native.
const FONT_CSS = `
:root {
  --font-stack: -apple-system, BlinkMacSystemFont, "Segoe UI Variable Text", "Segoe UI", system-ui, Ubuntu, Cantarell, sans-serif !important;
  --font-mono: ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace !important;
}
code, pre, kbd, samp { font-family: var(--font-mono) !important; }
`;

// The rail, or the desktop's top bar, is the window's handle (its links and
// buttons stay clickable), and a thin band along the top edge drags the pages
// that have neither; it stands down under the top bar, whose buttons it would cover.
const DRAG_CSS = `
:is(nav[aria-label="Primary"], [data-os-bar]) { -webkit-app-region: drag; }
:is(nav[aria-label="Primary"], [data-os-bar]) :is(a, button, input, select, textarea, [role="button"], [tabindex]) { -webkit-app-region: no-drag; }
body::before { content: ""; position: fixed; inset: 0 0 auto 0; height: 12px; z-index: 2147483647; -webkit-app-region: drag; }
body:has([data-os-bar])::before { display: none; }
`;

// Room for the traffic lights — withdrawn in fullscreen, where they leave.
const LIGHTS_CSS = `
nav[aria-label="Primary"] { padding-top: ${LIGHTS}px; }
[data-os-bar] { padding-left: ${LIGHTS_WIDE}px; }
`;

app.setName("Vasishta");
// An embedded browser is refused by some OAuth providers; drop the tokens
// that give it away.
app.userAgentFallback = app.userAgentFallback.replace(/ (Electron|Vasishta|vasishta-desktop)\/\S+/gi, "");

let win = null;
let web = null;
let origin = null;
// Whether the boot is over: until then the window shows the splash and nothing else.
let opened = false;
// Ends the wait for the user's model; set while the splash asks for one.
let accept = null;
let lightsKey = null;
// The boot as the splash last heard it, and which try it belongs to: a retry's
// steps must never be overwritten by the one before it, still winding down.
let boot = null;
let attempt = 0;

// --- remembered between launches: the window's frame and the last page -------

const stateFile = () => join(app.getPath("userData"), "window.json");

function readState() {
  try {
    return JSON.parse(readFileSync(stateFile(), "utf8"));
  } catch {
    return {};
  }
}

function writeState(patch) {
  try {
    writeFileSync(stateFile(), JSON.stringify({ ...readState(), ...patch }));
  } catch {
    /* unwritable — the next launch opens at the default frame */
  }
}

/** A saved frame is reused only while some display still shows its middle. */
function onScreen(b) {
  if (!b) return false;
  const x = b.x + b.width / 2;
  const y = b.y + b.height / 2;
  return screen.getAllDisplays().some(({ workArea: a }) => x >= a.x && x < a.x + a.width && y >= a.y && y < a.y + a.height);
}

// --- the app's one user ---------------------------------------------------------

const accountFile = () => join(app.getPath("userData"), "account.json");

function readAccount() {
  try {
    return JSON.parse(readFileSync(accountFile(), "utf8"));
  } catch {
    return null;
  }
}

/** A call to the agent through the web face, so the cookie it sets is the window's. */
function ask(path, body) {
  const post = { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) };
  return session.defaultSession.fetch(`${origin}/api/agent${path}`, { credentials: "include", ...(body ? post : {}) });
}

/** Sign the app's one user in: the admin, whom the server makes at its first boot with the
 *  password admin. An older installation made its own password and kept it in account.json.
 *  A login the server refuses is left to the web face's own sign-in. */
async function signIn() {
  const setup = await ask("/setup");
  if (!setup.ok) throw new Error(`Vasishta could not read its user.\n\n${await setup.text()}`);
  const { admin } = await setup.json();
  const back = await ask("/login", readAccount() ?? { username: admin, password: "admin" });
  if (back.status >= 500) throw new Error(`Vasishta could not sign in.\n\n${await back.text()}`);
}

// --- where the window may go --------------------------------------------------

const ours = (url) => {
  try {
    return origin !== null && new URL(url).origin === origin;
  } catch {
    return false;
  }
};

function outside(url) {
  if (/^(https?|mailto):/i.test(url)) void shell.openExternal(url);
}

function go(path) {
  if (win && opened) void win.webContents.loadURL(origin + path);
}

const SPLASH = join(HERE, "chrome", "splash.html");
const onSplash = (url) => url.split(/[?#]/)[0] === pathToFileURL(SPLASH).href;

function splash() {
  if (win && !onSplash(win.webContents.getURL())) void win.webContents.loadFile(SPLASH);
}

function tell(state) {
  boot = state;
  if (win && onSplash(win.webContents.getURL())) win.webContents.send("boot:state", state);
}

/** The boot as text, for a bug report. */
function diagnostics() {
  if (!boot) return "";
  const mark = { ok: "  OK  ", run: "  ..  ", fail: " FAIL ", skip: " SKIP ", wait: "      " };
  const lines = [`Vasishta ${boot.version} (${boot.mode}) on ${process.platform} ${process.arch}`, ""];
  for (const s of boot.steps) lines.push(`[${mark[s.state]}] ${s.label}${s.note ? ` (${s.note})` : ""}`);
  const f = boot.failure;
  if (f) lines.push("", f.headline, f.explain, ...(f.detail ? ["", f.detail] : []), ...(f.log ? ["", `Log: ${f.log}`] : []));
  return lines.join("\n");
}

/** Ask for the model and its key on the splash until a provider accepts them, then start
 *  the agent server again, since it reads its settings only as it starts. */
async function chooseModel(steps) {
  await steps.run("model", () => {
    const accepted = new Promise((resolve) => (accept = resolve));
    steps.ask(choices());
    return accepted;
  });
  steps.ask(null);
  await steps.run("restart", web.restartAgent);
}

/** Start the web face (and, packaged, everything behind it), showing each step on the splash. */
async function launch() {
  const run = ++attempt;
  web = null;
  origin = null;
  opened = false;
  splash();
  const mode = process.env.VASISHTA_DESKTOP_URL ? "attached" : LOCAL ? "packaged" : "from the repo";
  const steps = progress((state) => run === attempt && tell(state), { version: app.getVersion(), mode });
  const asks = LOCAL && !modelChosen();
  steps.plan([
    ...webSteps(),
    ...(LOCAL ? [{ id: "signin", label: "Signing in" }] : []),
    ...(asks ? [{ id: "model", label: "Choosing the model" }, { id: "restart", label: "Restarting the agent server with the key" }] : []),
    { id: "open", label: "Opening Vasishta" },
  ]);
  try {
    const started = await startWeb(steps);
    if (run !== attempt) return;
    web = started;
    origin = new URL(web.url).origin;
    if (LOCAL) await steps.run("signin", signIn);
    if (asks) await chooseModel(steps);
    steps.begin("open");
    opened = true;
    go(readState().path ?? "/");
  } catch (err) {
    if (run === attempt) steps.fail(failure(err));
  }
}

/** The splash's calls, from the splash page only. */
function answer(handler) {
  return (event, ...args) => (onSplash(event.senderFrame?.url ?? "") ? handler(...args) : undefined);
}

ipcMain.handle("boot:state", answer(() => boot));
ipcMain.handle(
  "boot:act",
  answer(async (id) => {
    const f = boot?.failure;
    if (id === "retry") void launch();
    else if (id === "fix" && f?.fix?.kind === "replace") {
      try {
        await stopHeldDev(f.fix.pid);
      } catch (err) {
        return { error: err instanceof Error ? err.message : String(err) };
      }
      void launch();
    } else if (id === "log" && f?.log) await shell.openPath(f.log);
    else if (id === "copy") clipboard.writeText(diagnostics());
    else if (id === "quit") app.quit();
    return {};
  }),
);
ipcMain.handle(
  "boot:model",
  answer(async (chosen) => {
    const error = await objection(chosen);
    if (error) return { error };
    keepModel(chosen);
    accept();
    return {};
  }),
);

// A picture of a part of the web face's own page, for the agent's see; asked by our page only.
ipcMain.handle("desktop:picture", async (event, box) => {
  if (!win || !ours(event.senderFrame?.url ?? "")) return null;
  const taken = await win.webContents.capturePage(box);
  return taken.toPNG().toString("base64");
});

function travel(where) {
  const history = win?.webContents.navigationHistory;
  if (where === "back" && history?.canGoBack()) history.goBack();
  if (where === "forward" && history?.canGoForward()) history.goForward();
}

// --- the desktop's layer of CSS -------------------------------------------------

async function lights(on) {
  const wc = win?.webContents;
  if (!MAC || !wc) return;
  if (lightsKey) await wc.removeInsertedCSS(lightsKey).catch(() => {});
  lightsKey = on && ours(wc.getURL()) ? await wc.insertCSS(LIGHTS_CSS) : null;
}

function dress(wc) {
  wc.on("dom-ready", () => {
    if (!ours(wc.getURL())) return;
    void wc.insertCSS(FONT_CSS);
    if (MAC) void wc.insertCSS(DRAG_CSS);
    lightsKey = null; // a new document carries none of the old sheets
    void lights(!win?.isFullScreen());
  });
}

function wire(wc) {
  wc.on("will-attach-webview", (_e, prefs) => {
    delete prefs.preload;
    prefs.nodeIntegration = false;
    prefs.contextIsolation = true;
    prefs.sandbox = true;
  });
  wc.setWindowOpenHandler(({ url }) => {
    if (!ours(url)) {
      outside(url);
      return { action: "deny" };
    }
    return {
      action: "allow",
      overrideBrowserWindowOptions: {
        width: 560,
        height: 720,
        backgroundColor: CANVAS,
        autoHideMenuBar: true,
        webPreferences: { sandbox: true, contextIsolation: true },
      },
    };
  });
  // A child window roams freely (the provider's consent pages), but whatever
  // it tries to open lands in the system browser.
  wc.on("did-create-window", (child) => {
    child.webContents.setWindowOpenHandler(({ url }) => {
      outside(url);
      return { action: "deny" };
    });
  });
  wc.on("will-navigate", (event, url) => {
    if (ours(url) || url.startsWith("file:")) return;
    event.preventDefault();
    outside(url);
  });
  wc.on("did-navigate", (_e, url) => {
    if (!ours(url)) return;
    const { pathname, search } = new URL(url);
    if (!TRANSIENT.some((p) => pathname === p || pathname.startsWith(`${p}/`))) writeState({ path: pathname + search });
  });
}

function createWindow() {
  const saved = readState();
  const frame = onScreen(saved.bounds) ? saved.bounds : { width: 1360, height: 880 };
  win = new BrowserWindow({
    ...frame,
    minWidth: 720,
    minHeight: 480,
    show: false,
    title: "Vasishta",
    backgroundColor: CANVAS,
    // On a Mac the traffic lights float over the rail; elsewhere the system's
    // own frame stays, its menu bar tucked behind Alt.
    ...(MAC ? { titleBarStyle: "hidden", trafficLightPosition: { x: 12, y: 12 } } : { autoHideMenuBar: true }),
    // webviewTag: the desktop's Browser app shows a site's page in a <webview>.
    // The preload gives the splash (a file: page) its window on the boot, and nothing to any other page.
    webPreferences: { sandbox: true, contextIsolation: true, webviewTag: true, preload: join(HERE, "chrome", "splash-preload.cjs") },
  });
  wire(win.webContents);
  dress(win.webContents);

  win.on("enter-full-screen", () => void lights(false));
  win.on("leave-full-screen", () => void lights(true));
  win.once("ready-to-show", () => win.show());
  win.on("close", () => writeState({ bounds: win.getNormalBounds() }));
  win.on("closed", () => {
    win = null;
    lightsKey = null;
  });

  if (opened) go(saved.path ?? "/");
  else splash();
}

// --- the menu ---------------------------------------------------------------

function menu() {
  const page = (label, accelerator, path) => ({ label, accelerator, click: () => go(path) });
  const history = (label, accelerator, where) => ({ label, accelerator, click: () => travel(where) });
  return Menu.buildFromTemplate([
    ...(MAC
      ? [
          {
            role: "appMenu",
            submenu: [
              { role: "about" },
              { type: "separator" },
              page("Settings…", "CmdOrCtrl+,", "/admin/settings"),
              { type: "separator" },
              { role: "services" },
              { type: "separator" },
              { role: "hide" },
              { role: "hideOthers" },
              { role: "unhide" },
              { type: "separator" },
              { role: "quit" },
            ],
          },
        ]
      : []),
    {
      label: "File",
      submenu: [
        page("New Chat", "CmdOrCtrl+N", "/chat/new"),
        { type: "separator" },
        // A browser is not signed in; the app is.
        ...(LOCAL
          ? []
          : [
              {
                label: "Open in Browser",
                accelerator: "CmdOrCtrl+Shift+O",
                click: () => win && outside(win.webContents.getURL()),
              },
              { type: "separator" },
            ]),
        MAC ? { role: "close" } : { role: "quit" },
      ],
    },
    { role: "editMenu" },
    {
      label: "View",
      submenu: [
        history("Back", "CmdOrCtrl+[", "back"),
        history("Forward", "CmdOrCtrl+]", "forward"),
        page("Home", "CmdOrCtrl+Shift+H", "/"),
        { type: "separator" },
        { label: "Reload", accelerator: "CmdOrCtrl+R", click: () => win?.webContents.reload() },
        { label: "Force Reload", accelerator: "CmdOrCtrl+Shift+R", click: () => win?.webContents.reloadIgnoringCache() },
        { label: "Developer Tools", accelerator: "Alt+CmdOrCtrl+I", click: () => win?.webContents.toggleDevTools() },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
    { role: "windowMenu" },
  ]);
}

// --- the app ----------------------------------------------------------------

if (!app.requestSingleInstanceLock()) app.quit();

app.on("second-instance", () => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
});

app.whenReady().then(async () => {
  const icon = join(HERE, "..", "build", "icon.png");
  if (MAC && !app.isPackaged && existsSync(icon)) app.dock.setIcon(nativeImage.createFromPath(icon));

  // The web face may ask for the microphone (talk), the clipboard and
  // fullscreen; nothing else, and nothing from any other origin.
  session.defaultSession.setPermissionRequestHandler((_wc, permission, done, details) =>
    done(PERMITTED.has(permission) && ours(details.requestingUrl ?? "")),
  );
  session.defaultSession.setPermissionCheckHandler((_wc, permission, requestingOrigin) =>
    PERMITTED.has(permission) && ours(requestingOrigin),
  );

  Menu.setApplicationMenu(menu());
  createWindow();

  await launch();
});

app.on("activate", () => {
  if (!win && app.isReady()) createWindow();
});

app.on("window-all-closed", () => {
  if (!MAC) app.quit();
});

// stopWeb, not web.stop: web is unset until the server answers, and a quit
// before then must still take the spawned one down.
app.on("before-quit", () => stopWeb());

// A terminal's Ctrl-C, its closing, or a kill quits the way ⌘Q does, so the
// server goes too.
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => app.quit());
