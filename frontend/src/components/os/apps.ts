// The desktop's apps, in one list: the rail's own links (but the chat, which is
// the desktop's ground), then the desktop's own apps, Terminal and System
// Monitor; and the apps a chat's players, maps and files open in (Music,
// Videos, YouTube, Maps, Gallery, Text Editor, Spreadsheet, Documents, Slides,
// Excalidraw, Charts, Vimeo, Spotify and the Google apps),
// shown in the app grid the dock's Apps tile opens. The dock, the app grid,
// the spotlight and every window's icon and path bar read them here.
//
// And each app's frame (frame.tsx), the one shape every window wears: its
// places down the sidebar (each an address), the query its toolbar's filter
// writes, the orders its sort offers, and whether its Grid/List switch applies
// and where it starts. A window stays in its home app's frame while it is at
// one of that app's places (Settings keeps its sections when it shows the
// Appearance page); elsewhere it wears the frame of the app it is at.
import { Icons, type IconType } from "@/lib/icons";
import { brandIcon } from "@/lib/marks";
import { TOOLS } from "@/components/tools/catalog";
import { LINKS, SETTINGS } from "@/components/vasishta/primary-nav";
import { appOf } from "./links";

export type App = { href: string; label: string; Icon: IconType };

export const APPS: App[] = [
  { href: "/chats", label: "Chats", Icon: Icons.Chat },
  ...LINKS.filter((link) => !link.hidden && link.href !== "/chat/new"),
  { href: "/terminal", label: "Terminal", Icon: Icons.Bash },
  { href: "/monitor", label: "System Monitor", Icon: Icons.Activity },
];

/** The Library's places, down its sidebar, as a file manager lists its
 *  locations: the sandbox's files, the services with how each is proven, and
 *  the standing triggers. Memories, the Timeline and Tools are apps of their
 *  own. */
export const PLACES: App[] = [
  { href: "/sandbox", label: "Sandbox", Icon: Icons.Sandbox },
  { href: "/applications", label: "Applications", Icon: Icons.AppGrid },
  { href: "/webhooks", label: "Webhooks", Icon: Icons.Webhook },
];

/** The pages that are part of Settings: wherever they are opened from, they open
 *  in the Settings window and keep its sections down the sidebar. */
const SETTING_PAGES = ["/admin/settings", "/appearance"];
export const inSettings = (href: string) => SETTING_PAGES.some((page) => appOf(page) === appOf(href));

/** Which window an address belongs to: the Library's places share one, as a file manager's
 *  locations do, and so do Settings' pages; every other app has its own. */
export function windowOf(href: string): string {
  const app = appOf(href);
  return PLACES.some((p) => appOf(p.href) === app) ? "library" : inSettings(`/${app}`) ? "settings" : app;
}

/** The dock: the primitives only. Library opens a window on the places; search is
 *  the top bar's (Ctrl K); the rest of the apps sit in the app grid. */
export const DOCK: App[] = [
  { href: "/sandbox", label: "Library", Icon: Icons.Library },
  { href: "/terminal", label: "Terminal", Icon: Icons.Bash },
  { href: "/admin/settings", label: "Settings", Icon: Icons.Settings },
];

/** The apps beyond the places, listed in the app grid: those a chat plays or shows things in
 *  (apps/media.ts DEFAULT_APPS), and the desktop's own. GitHub and Slack are packages (apps/),
 *  listed with the packages installed. */
export const TILE_APPS: App[] = [
  { href: "/music", label: "Music", Icon: Icons.Music },
  { href: "/videos", label: "Videos", Icon: Icons.Film },
  { href: "/youtube", label: "YouTube", Icon: brandIcon("google-youtube") },
  { href: "/maps", label: "Maps", Icon: Icons.Map },
  { href: "/gallery", label: "Gallery", Icon: Icons.Images },
  { href: "/notepad", label: "Notepad", Icon: Icons.Notepad },
  { href: "/browser", label: "Browser", Icon: Icons.Web },
  { href: "/text-editor", label: "Text Editor", Icon: Icons.TextEditor },
  { href: "/spreadsheet", label: "Spreadsheet", Icon: Icons.Sheet },
  { href: "/documents", label: "Documents", Icon: Icons.FileText },
  { href: "/slides", label: "Slides", Icon: Icons.FileSlides },
  { href: "/excalidraw", label: "Excalidraw", Icon: Icons.FileSketch },
  { href: "/charts", label: "Charts", Icon: Icons.Chart },
  { href: "/vimeo", label: "Vimeo", Icon: brandIcon("vimeo") },
  { href: "/spotify", label: "Spotify", Icon: brandIcon("spotify") },
  { href: "/google-calendar", label: "Google Calendar", Icon: brandIcon("google-calendar") },
  { href: "/google-docs", label: "Google Docs", Icon: brandIcon("google-docs") },
  { href: "/google-sheets", label: "Google Sheets", Icon: brandIcon("google-sheets") },
  { href: "/google-slides", label: "Google Slides", Icon: brandIcon("google-slides") },
  { href: "/google-drive", label: "Google Drive", Icon: brandIcon("google-drive") },
  { href: "/installer", label: "Installer", Icon: Icons.Toolkit },
  { href: "/store", label: "Store", Icon: Icons.Store },
  { href: "/manual", label: "Manual", Icon: Icons.Manual },
  { href: "/benchmark", label: "Benchmark", Icon: Icons.Benchmarks },
  { href: "/mario", label: "Mario", Icon: Icons.Game },
  { href: "/fuse", label: "Fuse", Icon: Icons.Bomb },
  { href: "/chess", label: "Chess", Icon: Icons.Chess },
  { href: "/tic-tac-toe", label: "Tic Tac Toe", Icon: Icons.TicTacToe },
  { href: "/sudoku", label: "Sudoku", Icon: Icons.Sudoku },
  { href: "/throttle", label: "Throttle", Icon: Icons.Bike },
];

/** The glyph of each package installed from a .agent file, by its manifest's name: the apps of
 *  the apps repository and the four under apps/. A package not named here wears the app grid's. */
export const PACKAGES: Record<string, IconType> = {
  bank: Icons.Bank,
  calendar: Icons.Calendar,
  chat: Icons.Channel,
  clock: Icons.Timer,
  github: brandIcon("github"),
  "google-calendar": brandIcon("google-calendar"),
  hearth: Icons.Home,
  insurance: Icons.Insurance,
  lantern: Icons.Cinema,
  mail: Icons.Mail,
  notes: Icons.Notes,
  pigeon: Icons.Messages,
  quill: Icons.Market,
  raga: Icons.Piano,
  sheets: Icons.Sheet,
  slack: Icons.Channel,
  tasks: Icons.List,
  travel: Icons.Travel,
};

/** The app an address belongs to, as the path bar names it; a chat's run review belongs to the chats. */
export function appFor(href: string): App {
  const app = appOf(href);
  const known = [...APPS, ...TILE_APPS, ...LINKS, ...PLACES].find((a) => appOf(a.href) === app);
  if (known) return known;
  if (app === "chat") return { href: "/chats", label: "Chats", Icon: Icons.Chat };
  // An installed package's app: one window per package, named as its manifest names it.
  if (app.startsWith("apps/")) {
    const name = decodeURIComponent(app.slice("apps/".length));
    return { href: `/${app}`, label: name, Icon: PACKAGES[name] ?? Icons.AppGrid };
  }
  return { href: `/${app}`, label: app || "Window", Icon: Icons.File };
}

export type View = "grid" | "list";

export type Frame = {
  /** Down the sidebar, each an address the window goes to. */
  places?: App[];
  /** The query parameter the toolbar's filter writes, when the app reads one. */
  filter?: string;
  /** The orders the toolbar's sort offers, written to `sort`; the first is the default. */
  sorts?: { value: string; label: string }[];
  /** Where Grid/List starts, written to `view`; absent, the switch is off. */
  view?: View;
  /** A query part that, when the address has it, shows one thing full-bleed: no sidebar, no toolbar. */
  bare?: string;
};

export const FRAMES: Record<string, Frame> = {
  journey: {},
  benchmark: { places: [{ href: "/benchmark", label: "Install", Icon: Icons.Toolkit }] },
  gallery: {
    places: [
      { href: "/gallery", label: "All", Icon: Icons.FileImage },
      { href: "/gallery?show=image", label: "Images", Icon: Icons.FileImage },
      { href: "/gallery?show=pdf", label: "PDFs", Icon: Icons.FileText },
    ],
    filter: "q",
    view: "grid",
    bare: "item",
  },
  videos: { filter: "q", view: "grid", bare: "item" },
  memories: {
    places: [
      { href: "/memories", label: "All memories", Icon: Icons.Memory },
      { href: "/memories?place=fact", label: "Facts", Icon: Icons.FileText },
      { href: "/memories?place=procedure", label: "Procedures", Icon: Icons.Procedure },
      { href: "/memories?place=pinned", label: "Pinned rule", Icon: Icons.Pointer },
    ],
    filter: "q",
    sorts: [
      { value: "used", label: "Most used" },
      { value: "new", label: "Newest" },
      { value: "az", label: "A to Z" },
    ],
    view: "grid",
  },
  webhooks: {
    filter: "q",
    view: "list",
  },
  clock: {
    filter: "q",
    view: "list",
  },
  "admin/notifications": {
    places: [
      { href: "/admin/notifications", label: "All", Icon: Icons.Notifications },
      { href: "/admin/notifications?state=unread", label: "Unread", Icon: Icons.NeedsYou },
      { href: "/admin/notifications?state=read", label: "Read", Icon: Icons.Check },
    ],
  },
  store: {
    places: [
      { href: "/store", label: "Discover", Icon: Icons.Store },
      { href: "/store?show=apps", label: "Apps", Icon: Icons.AppGrid },
      { href: "/store?show=integrations", label: "Integrations", Icon: Icons.Services },
      { href: "/store?show=games", label: "Games", Icon: Icons.Game },
      { href: "/store?show=installed", label: "Installed", Icon: Icons.Check },
      { href: "/store?show=updates", label: "Updates", Icon: Icons.Update },
    ],
    filter: "q",
    bare: "open",
  },
  sandbox: {
    filter: "q",
    sorts: [
      { value: "new", label: "Newest" },
      { value: "az", label: "A to Z" },
      { value: "size", label: "Largest" },
    ],
    view: "grid",
  },
  applications: {
    filter: "q",
    view: "grid",
  },
  // Every tool together, then one place a tool.
  tools: {
    places: [
      { href: "/tools", label: "All tools", Icon: Icons.Tools },
      ...TOOLS.map(({ name, title, Icon }) => ({ href: `/tools/${name}`, label: title, Icon })),
    ],
  },
  "admin/settings": {
    places: SETTINGS.map(({ href, label, Icon }) => ({ href, label, Icon })),
  },
};

/** Whether `href` is at `place`: the same path, and every query part the place names. */
export function atPlace(href: string, place: string): boolean {
  const here = new URL(href, "http://desktop");
  const there = new URL(place, "http://desktop");
  if (here.pathname !== there.pathname) return false;
  return [...there.searchParams].every(([key, value]) => here.searchParams.get(key) === value);
}

/** The frame a window wears at `href`, having opened in `home`. */
export function frameFor(home: string, href: string): Frame | null {
  const homed = FRAMES[inSettings(home) ? "admin/settings" : appOf(home)];
  if (homed?.places?.some((p) => atPlace(href, p.href) || new URL(href, "http://desktop").pathname.startsWith(`${new URL(p.href, "http://desktop").pathname}/`))) {
    return homed;
  }
  return FRAMES[appOf(href)] ?? null;
}
