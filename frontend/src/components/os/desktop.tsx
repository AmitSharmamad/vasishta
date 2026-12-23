"use client";

// The desktop (/os): the chat is the ground, and the rest of the app opens as
// windows over it; an install or uninstall the chat runs opens its own window
// (install-window.tsx), and whatever it waits on you for opens as a dialog
// (pause-window.tsx). A top bar frames it: on the left the Vasishta mark (the
// overview of every chat and window), where you are (the chat, or the window in
// front, "Library · Memories"), and what waits on you; on the right one search
// (Ctrl K), the clock and its day (clock-menu.tsx) and who is signed in
// (user-menu.tsx: Settings, Lock, Log out). A slim dock floats at the left edge,
// so the bottom stays the composer's: Chat, Library, Terminal, the pinned
// services (GitHub, Slack), Settings and Apps; it magnifies under the pointer
// and names each app beside it. On a phone it is the tab bar at the foot.
// Library is one window over the places (apps.ts PLACES), listed down its
// sidebar. The chat is the
// console itself, as the chat page mounts it; every other page is the page
// itself, drawn in a window (window.tsx). A link anywhere goes where links.ts
// says: a link opens in place in the window of its app (raised, or a new
// one), a Ctrl or middle click in a fresh window, and the dock raises an
// app's window as it stands. The file
// viewer the chat opens stays the app's own, docked on the right. Behind it
// all, the background picked in Settings (lib/prefs.ts Theme), the rings or a
// photograph, drawn by its theme (src/themes) and os.css; the face and the desktop's
// own pointer and hand (look.ts).
//
// Keys, as on the desktops this one borrows from: Super L locks (lock.tsx),
// ⌘K or Ctrl Space opens the spotlight (spotlight.tsx) in place of the app's
// command palette, which the desktop holds back, Alt Tab switches windows, a
// right click on the ground opens the desktop menu (app/menu.tsx), and the
// dock's Apps tile opens the app grid. Activities opens from the top bar only.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { AppRow, ChatRow } from "@/lib/agent";
import { EmbeddedChat, type ModelChoices } from "@/components/chat/console";
import { FILES } from "@/components/chat/render/files";
import { RenderWindow, type OpenWindow } from "@/components/chat/render/session";
import { useWide } from "@/components/chat/render/stage-card";
import { Icons, type IconType } from "@/lib/icons";
import { showFile, usePanelWidth, useViewer } from "@/lib/viewer";
import { useInstall } from "@/lib/installs";
import { useRunning } from "@/lib/processes";
import { hashOf } from "@/lib/chat-stream";
import { usePrefs } from "@/lib/prefs";
import { isGlobal, usePauses, type Pause } from "@/lib/pauses";
import { Cursor } from "@/atty/cursor";
import { newId, report, serve, showsOf, type Opening, type Shown } from "@/atty/windows";
import { docHref } from "@/lib/search-url";
import { viewOf } from "@/lib/files";
import { useSounds } from "@/lib/sounds";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { APPS, DOCK, PACKAGES, PLACES, TILE_APPS, appFor, inSettings, packageLabel, windowOf, type App } from "./apps";
import { DEFAULT_APPS, appHref, itemName, remember, type AppView } from "./apps/media";
import { appAddress } from "./apps/registry";
import { appOf, catchLinks, chatHref, routeOf, type Route } from "./links";
import { Banner, WorkingPill, useWaiting } from "./banner";
import { ClockMenu } from "./clock-menu";
import { LockScreen } from "./lock";
import { useDesktopLook } from "./look";
import { Spotlight } from "./spotlight";
import { Switcher, type Choice } from "./switcher";
import { DesktopChat, DesktopOpen } from "./open";
import { Menu, type MenuItem } from "@/components/app/menu";
import { InstallPill, InstallWindow } from "./install-window";
import { useApps, usePackages } from "./packages";
import { packageFor, packageHref } from "./apps/open-with";
import { PauseCorner, PauseWindow } from "./pause-window";
import { UserMenu } from "./user-menu";
import { SystemMenu } from "./system-menu";
import { AboutDialog, MakersDialog } from "@/components/vasishta/about";
import { saveDesktop, savedDesktop } from "./saved-desktop";
import { OsWindow, appKeyOf, type Size, type Spot } from "./window";
import { lookOf, type Look } from "@/themes";
import type { Doing, SceneChat } from "@/themes/scene";
import { tileAt, chatRoom } from "./tiles";
import { stillness } from "@/lib/appearance";
import { BEHIND, Numbers, Space, useBehind } from "./workspace";
import { shortcutFor, shortcutOn } from "@/lib/shortcuts";
import { photoOf } from "@/lib/wallpapers";
import type { Snap } from "./snap-layouts";

/** One window: where it opened, where it is now, and an address the desktop last sent it to. */
/** A window: `space` is the number of the workspace it stands in (workspace.tsx); `key` names it to the agent (atty/windows.ts); `agent` when the agent's open opened it, `by` the
 *  chat that asked, `taken` while the user has it, from their press in it until they give it back; `spot` and `size` once the user has dragged it. */
export type Win = { id: number; space: number; key: string; agent?: boolean; by?: string; taken?: boolean; shows?: string | null; start: string; at: string; goTo?: { href: string; n: number }; z: number; hidden: boolean; title: string; name?: string; snap?: Snap; spot?: Spot; size?: Size };

/** The address a window opens on for what the agent's open found (atty/windows.ts); null when no app opens it. */
function hrefOf(opening: Opening, packages: AppRow[]): string | null {
  if (opening.kind === "file") {
    const file = { path: opening.id, name: opening.id.slice(opening.id.lastIndexOf("/") + 1), content_type: "" };
    const own = packageFor(packages, file);
    const view = viewOf(file);
    if (own) return packageHref(own, file);
    return view && view in DEFAULT_APPS ? appHref(view as AppView, { type: view, props: { path: file.path, name: file.name } }) : null;
  }
  const chat = opening.chat ?? opening.id;
  const at = opening.chat ? `&at=${encodeURIComponent(opening.id)}` : "";
  const hrefs: Record<string, string> = {
    chat: `/chats?chat=${encodeURIComponent(chat)}${at}`,
    memory: appHref("Memory", { type: "Memory", props: { id: opening.id } }),
    document: docHref({ id: opening.id }),
    timer: `/clock/${encodeURIComponent(opening.id)}`,
    // A default package answers its desktop address; any other app, its name.
    app: opening.id.startsWith("/") ? opening.id : appAddress(opening.id),
  };
  return hrefs[opening.chat ? "chat" : opening.kind] ?? null;
}

/** The app a window is of, by the name the server has it under; the first part of its address for a page of none. */
function appNameOf(apps: AppRow[], at: string): string {
  const win = windowOf(at);
  const its = (row: AppRow) => windowOf(row.origin === "default" && row.entry ? row.entry : appAddress(row.name)) === win;
  return (apps.find((row) => row.name === win) ?? apps.find(its))?.name ?? win;
}

/** Bring one window to the front, shown. */
function raise(all: Win[], id: number): Win[] {
  const z = Math.max(0, ...all.map((w) => w.z)) + 1;
  return all.map((w) => (w.id === id ? { ...w, z, hidden: false } : w));
}

/** Every window of the first workspace minimised: the chat alone. */
const minimised = (all: Win[]) => all.map((w) => (w.space === 1 ? { ...w, hidden: true } : w));

/** The window an app's address opens in: the app's own in this workspace, the one in front of several, else the user's
 *  in another. The user's press never takes a window the agent works in, nor a press in one of those (`from`) the user's. */
function windowFor(all: Win[], href: string, space: number, from?: Win): Win | undefined {
  const its = (w: Win) => Boolean(w.agent && !w.taken);
  const theirs = from !== undefined && its(from);
  const mine = [...all].sort((a, b) => b.z - a.z).filter((w) => windowOf(w.at) === windowOf(href) && its(w) === theirs);
  return mine.find((w) => w.space === space) ?? (theirs ? undefined : mine[0]);
}

/** The workspace the agent's windows of a chat stand in: the one it has, else the next number with no window. */
function spaceFor(all: Win[], by: string | undefined): number {
  const its = all.find((w) => w.agent && w.by === by);
  if (its) return its.space;
  let n = 2;
  while (all.some((w) => w.space === n)) n += 1;
  return n;
}

/** The window a held click or typing is for, as its call names it, and the point of a click; null for every other call. */
function heldIn({ entry }: Pause): { key: string; at?: { x: number; y: number } } | null {
  const one = entry.calls.find((call) => call.tool === "mouse" || call.tool === "keyboard");
  const { window: named, x, y } = (one?.args ?? {}) as { window?: string; x?: number; y?: number };
  if (!named) return null;
  return { key: named.slice(named.indexOf("#") + 1), at: x === undefined || y === undefined ? undefined : { x, y } };
}

/** The Chats app's address for a chat to open or bring forward, or a new one (with `draft` in its box). */
let commands = 0;
function chatsCommand(chat: string | null, draft?: string, send = false): string {
  const q = new URLSearchParams(chat ? { chat } : { new: "1", ...(draft ? { draft } : {}), ...(send && draft ? { send: "1" } : {}) });
  q.set("n", String(++commands));
  return `/chats?${q}`;
}

/** What covers the desktop, one at a time. */
type Over = "none" | "activities" | "apps" | "spotlight";

export function Desktop({
  chat,
  chats,
  unread,
  models,
  prompt,
}: {
  chat: string | null;
  chats: ChatRow[];
  unread: number;
  models: ModelChoices | null;
  prompt: string | null;
}) {
  const router = useRouter();
  useDesktopLook();
  useSounds();
  const { theme } = usePrefs();
  /** The bar from a tablet up: a button a window, by name, as a Linux panel's; on a phone, a tab an app. */
  const named = useWide();
  const look = lookOf(theme.look);
  /** Windows side by side beside the chat, where the theme has them so and the screen has the room. */
  const tiles = useWide("(min-width: 80rem)") && Boolean(look.tiles);
  /** The theme's own scene behind the desktop, where it has one (themes/scene.ts), its room in the bar, and how often the user went somewhere: it comes home for that. */
  const Scene = named ? look.Scene : undefined;
  /** The scene is the desktop's own picture, unless the user picked a photograph. */
  const ownGround = Scene !== undefined && theme.wallpaper === "rings";
  const [sceneBar, setSceneBar] = useState<HTMLElement | null>(null);
  const [arrivals, setArrivals] = useState(0);
  const arrive = useCallback(() => setArrivals((n) => n + 1), []);
  /** All that holds a chat: the ground and the windows over it. */
  const ground = useRef<HTMLDivElement>(null);
  /** The chat on the ground: the one it talks in, null while new, the one it opened with, null for a new one, and how many it has held. */
  const [talk, setTalk] = useState<{ id: string | null; first: string | null; n: number }>({ id: null, first: null, n: 0 });
  const [wins, setWins] = useState<Win[]>([]);
  /** The workspace in view. One whose last window closed is gone, and the first is in view again. */
  const [space, setSpace] = useState(1);
  if (space !== 1 && !wins.some((w) => w.space === space)) setSpace(1);
  /** Another in view for a moment, for the agent's picture of a window there. */
  const [glance, setGlance] = useState<number | null>(null);
  const spaces = [...new Set([1, ...wins.map((w) => w.space)])].sort((a, b) => a - b);
  const behind = (n: number) => n !== (glance ?? space);
  useBehind();
  const waiting = useWaiting(ground);
  // What the chat waits on you for, as a dialog until hidden; Waiting on you brings it back.
  const pauses = usePauses();
  const pause = pauses.findLast((one) => one.entry.calls.some(isGlobal)) ?? null;
  const [tucked, setTucked] = useState<string | null>(null);
  const pauseShown = pause !== null && pause.key !== tucked;
  /** The chats that wait on the user: for a held call's say, or, on the ground, for anything its card asks. */
  const waits = new Set(pauses.flatMap((one) => (one.chat ? [one.chat] : [])));
  if (talk.id && waiting?.closest("[data-os-ground]")) waits.add(talk.id);
  const waitingIn = new Set(wins.flatMap((w) => (w.agent && w.by && waits.has(w.by) ? [w.space] : [])));
  const processes = useRunning();
  const runs = new Set(processes.map((row) => hashOf(row.chat)));
  /** Those the agent works in now: a chat that opened a window there has its turn running. */
  const working = new Set(wins.flatMap((w) => (w.agent && w.by && runs.has(w.by) ? [w.space] : [])));
  const winsRef = useRef(wins);
  const spaceRef = useRef(space);
  const [over, setOver] = useState<Over>("none");
  const [locked, setLocked] = useState(false);
  /** About Vasishta, or its makers, open from the system menu. */
  const [about, setAbout] = useState<"none" | "about" | "makers">("none");
  const [who, setWho] = useState<{ name: string; username: string } | null>(null);
  const [switching, setSwitching] = useState<number | null>(null);
  const switchAt = useRef<number | null>(null);
  const viewer = useViewer();
  const panel = usePanelWidth();
  const split = viewer !== null && !viewer.mini;
  /** The stage's panel, docked on the right, takes its width from the windows. */
  const beside = split ? { right: panel } : undefined;
  // The chat's install or uninstall: its window open until hidden or, once done, closed.
  const install = useInstall();
  const [placed, setPlaced] = useState<{ key: string; at: "hidden" | "closed" } | null>(null);
  const installAt = install ? (placed?.key === install.key ? placed.at : "open") : "closed";
  const toggle = (to: Over) => setOver((o) => (o === to ? "none" : to));

  useEffect(() => {
    let alive = true;
    fetch("/api/agent/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((me: { name: string; username: string } | null) => alive && setWho(me))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  // The packages installed, as apps of the grid and the spotlight (packages.ts reads them again when one changes).
  const packages = usePackages();
  const apps = useApps();
  const packaged: App[] = packages
    .filter((row) => row.entry)
    .map((row) => ({ href: `/apps/${encodeURIComponent(row.name)}`, label: packageLabel(row.name), Icon: PACKAGES[row.name] ?? Icons.AppGrid }));

  /** Follow a route: a chat swaps the ground; a page opens in its app's window
   *  (sent there when `follow`, raised as it stands when not), or in a fresh one. It opens in the
   *  workspace it was asked in, `from`: the one in view, or the one behind where the agent pressed. */
  const go = useCallback(
    (asked: Exclude<Route, { kind: "leave" }>, fresh = false, follow = true, from?: Win) => {
      const here = from?.space ?? spaceRef.current;
      if (here === spaceRef.current) setOver("none");
      if (!from) arrive();
      // A draft is sent at once only from the desktop's own search: a link in a window, which the agent can press, fills the box.
      // A chat opens in the Chats app: its window is told which, with a fresh count so the same
      // chat asked twice still comes forward (apps/chats.tsx reads the command).
      const route: Extract<Route, { kind: "window" }> =
        asked.kind === "chat" ? { kind: "window", href: chatsCommand(asked.chat, asked.draft, asked.send && !from) } : asked;
      if (asked.kind === "chat") follow = true;
      const there = fresh ? undefined : windowFor(winsRef.current, route.href, here, from);
      if (there && here === spaceRef.current) setSpace(there.space);
      setWins((all) => {
        // The Library's places are one window, as a file manager's are, and so are
        // Settings' pages: each walks between them (apps.ts windowOf). With several
        // windows of one app (two Chats windows), the one in front is told.
        const open = fresh ? undefined : windowFor(all, route.href, here, from);
        if (open) {
          const sent = follow && open.at !== route.href ? { href: route.href, n: (open.goTo?.n ?? 0) + 1 } : open.goTo;
          return raise(all.map((w) => (w.id === open.id ? { ...w, goTo: sent } : w)), open.id);
        }
        const id = Math.max(0, ...all.map((w) => w.id)) + 1;
        return raise([...all, { id, space: here, key: newId(), agent: from?.agent && !from.taken, by: from?.by, start: route.href, at: route.href, z: 0, hidden: false, title: "" }], id);
      });
    },
    [arrive],
  );
  /** An app from the dock, the grid or a menu: its window as it stands, or a new one at `href`. */
  const open = (href: string) => {
    const route = routeOf(new URL(href, window.location.origin));
    if (route.kind !== "leave") go(route, false, false);
  };

  const onLeave = useCallback((route: Exclude<Route, { kind: "leave" }>, fresh: boolean, key: string) => go(route, fresh, true, winsRef.current.find((w) => w.key === key)), [go]);

  /** A thing a chat shows, opened in its default app's window (apps/media.ts) and listed there. */
  const openWindow = useCallback<OpenWindow>(
    ({ session, element, label, id }) => {
      if (!(element.type in DEFAULT_APPS)) return;
      const kind = element.type as AppView;
      remember({ id, kind, element, label, session });
      const route = routeOf(new URL(appHref(kind, element), window.location.origin));
      if (route.kind !== "leave") go(route);
    },
    [go],
  );

  // A chat staging what is not a file: on the desktop it opens in
  // its app's window (apps/media-app.tsx) instead of the stage, which closes.
  // A file of the chat stays on the stage beside it; its card's window icon
  // opens it in its app instead.
  useEffect(() => {
    if (!viewer?.element || viewer.mini) return;
    const { element, session } = viewer;
    if (!(element.type in DEFAULT_APPS) || element.type in FILES) return;
    // Handed over once the stage's own update has settled, not inside it.
    const handOver = setTimeout(() => {
      openWindow({ session, element, label: viewer.label ?? element.type, id: viewer.id ?? JSON.stringify(element.props) });
      showFile(session, null);
    });
    return () => clearTimeout(handOver);
  }, [viewer, openWindow]);
  // A .agent file a chat shows is not viewed: it goes to the installer's window.
  useEffect(() => {
    if (!viewer?.file || viewer.view !== "Installer" || viewer.mini) return;
    const { file, session } = viewer;
    const handOver = setTimeout(() => {
      const element = { type: "Installer", props: { path: file.staged_file, name: file.name } };
      openWindow({ session, element, label: file.name, id: file.staged_file });
      showFile(session, null);
    });
    return () => clearTimeout(handOver);
  }, [viewer, openWindow]);
  /** The chat on the ground of the first workspace, alone. */
  const home = () => {
    arrive();
    setSpace(1);
    setWins(minimised);
  };
  /** Puts a chat on the ground, in place of the one there, and shows it. */
  const openOnDesktop = (chat: string) => {
    setTalk((t) => (t.id === chat ? t : { id: chat, first: chat, n: t.n + 1 }));
    home();
  };
  /** Closing windows. Chats is the main app: its last window only hides, so its tabs and the
   *  chats running in them survive and come back from the dock as they were. */
  const closing = (all: Win[], gone: (w: Win) => boolean): Win[] => {
    const keep = all.filter((w) => !gone(w));
    if (keep.some((w) => appOf(w.at) === "chats")) return keep;
    const last = all.find((w) => appOf(w.at) === "chats");
    return last ? [...keep, { ...last, hidden: true }] : keep;
  };

  const order = [...wins].sort((a, b) => b.z - a.z);
  /** The windows of the workspace in view: the bar, the switcher and the overview are of these alone. */
  const here = wins.filter((w) => w.space === space);
  const orderHere = order.filter((w) => w.space === space);
  const choices: Choice[] = [
    ...orderHere.filter((w) => !w.hidden).map((w) => ({ key: String(w.id), title: w.title || "…", app: appKeyOf(w.at), Icon: appFor(w.at).Icon })),
    ...orderHere.filter((w) => w.hidden).map((w) => ({ key: String(w.id), title: w.title || "…", app: appKeyOf(w.at), Icon: appFor(w.at).Icon })),
  ];
  const choicesRef = useRef(choices);
  useEffect(() => {
    choicesRef.current = choices;
  });

  useEffect(() => catchLinks(window, (route, fresh) => go(route.kind === "chat" ? { ...route, send: false } : route, fresh)), [go]);
  // A reload brings back the desktop this tab had. Read after the first draw, which is the server's
  // and knows no window, and before the address below, whose window opens over them.
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current) return;
    const timer = setTimeout(() => {
      restored.current = true;
      const was = savedDesktop();
      if (!was) return;
      winsRef.current = was.wins;
      spaceRef.current = was.space;
      setWins(was.wins);
      setSpace(was.space);
      setTalk((t) => (was.chat ? { id: was.chat, first: was.chat, n: t.n + 1 } : t));
    }, 0);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (restored.current) saveDesktop({ wins, space, chat: talk.id });
  }, [wins, space, talk.id]);
  // How the desktop starts, read once from its address, which then clears: Chats only on the
  // chat the address names (/os?chat=, /os?draft=), else no window; then over it the app the
  // address asks for (/os?open=/manual, F1 from another page).
  const boot = useRef<{ chats: string | null; open: string | null } | null>(null);
  useEffect(() => {
    if (!boot.current) {
      const url = new URL(window.location.href);
      const asked = url.searchParams.get("chat");
      const draft = url.searchParams.get("draft");
      const at = url.searchParams.get("open");
      for (const key of ["chat", "draft", "open"]) url.searchParams.delete(key);
      window.history.replaceState(null, "", `${url.pathname}${url.search}`);
      boot.current = { chats: asked || draft ? chatsCommand(asked, draft ?? undefined) : null, open: at?.startsWith("/") ? at : null };
    }
    const { chats: home, open: at } = boot.current;
    // On the next tick: the windows open as an answer to the address, not inside the effect's own render.
    const timer = setTimeout(() => {
      if (home) go({ kind: "window", href: home });
      const route = at ? routeOf(new URL(at, window.location.origin)) : null;
      if (route && route.kind !== "leave") go(route, false, true);
    }, 0);
    return () => clearTimeout(timer);
  }, [go]);
  /** New chat, from the bar, the menu or Ctrl Shift O, where you are: a new tab in the Chats
   *  window in front, else the chat on the ground begun again and the desktop shown. */
  const newChat = useCallback(() => {
    const top = [...wins].sort((a, b) => b.z - a.z).find((w) => !w.hidden && w.space === space);
    if (top && windowOf(top.at) === windowOf("/chats")) {
      go({ kind: "chat", chat: null, hash: "" });
      return;
    }
    arrive();
    setTalk((t) => (t.id ? { id: null, first: null, n: t.n + 1 } : t));
    setSpace(1);
    setWins(minimised);
  }, [wins, space, go, arrive]);
  useEffect(() => {
    if (locked) return;
    // The desktop's shortcuts, from the one list (lib/shortcuts.ts), each asked at the press
    // whether it's on: the app's own (Settings, New chat, Manual) open here, as windows or a
    // fresh chat; the apps follow the dock's order (Alt 1…3, Alt 0 all of them).
    const APP_KEYS: Record<string, string> = {
      "app-library": "/sandbox",
      "app-terminal": "/terminal",
      settings: "/admin/settings",
      help: "/manual",
    };
    const onDown = (event: KeyboardEvent) => {
      const shortcut = shortcutFor(event, "desktop");
      if (!shortcut || shortcut.id === "shortcuts") return;
      if (shortcut.id === "close-layer") {
        setOver("none");
        return;
      }
      if (shortcut.id === "search" && event.code === "Space") {
        event.preventDefault();
        setOver((o) => (o === "spotlight" ? "none" : "spotlight"));
      } else if (shortcut.id === "lock") {
        event.preventDefault();
        setLocked(true);
      } else if (shortcut.id === "switch") {
        event.preventDefault();
        const n = choicesRef.current.length;
        if (!n) return;
        switchAt.current = ((switchAt.current ?? 0) + (event.shiftKey ? n - 1 : 1)) % n;
        setSwitching(switchAt.current);
      } else if (shortcut.id === "app-chat") {
        event.preventDefault();
        go({ kind: "window", href: "/chats" }, false, false);
      } else if (shortcut.id === "new-chat") {
        event.preventDefault();
        newChat();
      } else if (shortcut.id === "apps") {
        event.preventDefault();
        setOver((o) => (o === "apps" ? "none" : "apps"));
      } else if (APP_KEYS[shortcut.id]) {
        event.preventDefault();
        setOver("none");
        const route = routeOf(new URL(APP_KEYS[shortcut.id]!, window.location.origin));
        if (route.kind !== "leave") go(route, false, false);
      }
    };
    const onUp = (event: KeyboardEvent) => {
      if (event.key === "Alt" && switchAt.current !== null) {
        const pick = choicesRef.current[switchAt.current];
        switchAt.current = null;
        setSwitching(null);
        arrive();
        if (pick) setWins((all) => raise(all, Number(pick.key)));
      }
    };
    // ⌘K is the spotlight here: caught before the command palette's own listener hears it.
    const onPalette = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "k" || !shortcutOn("search")) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      setOver((o) => (o === "spotlight" ? "none" : "spotlight"));
    };
    window.addEventListener("keydown", onPalette, true);
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    return () => {
      window.removeEventListener("keydown", onPalette, true);
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
    };
  }, [go, locked, newChat, router, arrive]);

  /** A right click on the ground itself, never on what the chat holds. */
  const bare = (target: Element) => !target.closest("a, button, pre, code, [data-os-window], [data-os-dock]");
  const menuItems: MenuItem[] = [
    { label: "New chat", Icon: Icons.NewChat, onSelect: newChat },
    { label: "Open Files", Icon: Icons.Folder, onSelect: () => open("/sandbox") },
    { label: "Open Terminal", Icon: Icons.Bash, onSelect: () => open("/terminal") },
    "rule",
    ...(chat ? [{ label: "Review this run", Icon: Icons.Spawn, onSelect: () => open(`/chat/${encodeURIComponent(chat)}/review`) } satisfies MenuItem] : []),
    { label: "Apps", Icon: Icons.More, onSelect: () => setOver("apps") },
    "rule",
    { label: "Show desktop", Icon: Icons.Minimise, onSelect: home },
    { label: "Change wallpaper…", Icon: Icons.Appearance, onSelect: () => open("/appearance") },
    { label: "Desktop settings", Icon: Icons.Settings, onSelect: () => open("/admin/settings") },
  ];
  /** A page opened from code on the ground: in its app's window, or a fresh one. */
  const openHref = useCallback(
    (href: string, fresh: boolean) => {
      const route = routeOf(new URL(href, window.location.origin));
      if (route.kind === "leave") return void window.open(href, "_blank", "noopener");
      go(route, fresh);
    },
    [go],
  );

  /** A workspace's windows standing side by side, in the order they opened: all in sight but one that fills the desktop. */
  const tiledIn = (n: number) => (tiles ? wins.filter((w) => w.space === n && !w.hidden && !w.agent && w.snap !== "max") : []);
  const tiled = tiledIn(1);
  const frontWin = orderHere.find((w) => !w.hidden);
  // The top bar's "where": the window in front by its app and page, or the chat on the ground.
  const where = frontWin
    ? PLACES.some((p) => appOf(p.href) === appOf(frontWin.at))
      ? { app: "Library", place: frontWin.title || appFor(frontWin.at).label }
      : inSettings(frontWin.at)
        ? { app: "Settings", place: frontWin.title && frontWin.title !== "Settings" ? frontWin.title : "" }
        : { app: appFor(frontWin.at).label, place: frontWin.title && frontWin.title !== appFor(frontWin.at).label ? frontWin.title : "" }
    : null;
  const focus = (id: number) => {
    arrive();
    setWins((all) => raise(all, id));
  };
  const front = frontWin?.id;
  /** The newest question asked on a chat's card that is not in view: that chat behind the windows, or in another workspace. */
  const inView = (one: Pause) => (one.shownIn === talk.id ? space === 1 && (!frontWin || tiled.length > 0) : !!frontWin && appOf(frontWin.at) === "chats");
  const corner = pauses.findLast((one) => !one.entry.calls.some(isGlobal) && !inView(one)) ?? null;
  const held = corner && heldIn(corner);
  const cornerIn = held ? wins.find((w) => w.key === held.key) : undefined;
  /** Where the question would land: the window it names, else the chat that asks. */
  const showCorner = () => {
    if (cornerIn) {
      setSpace(cornerIn.space);
      focus(cornerIn.id);
    } else if (corner?.shownIn && corner.shownIn !== talk.id) go({ kind: "chat", chat: corner.shownIn, hash: "" });
    else home();
  };
  // The windows as the agent's open, see and close reach them: the list each render, the moves while mounted.
  const shownToAgent: Shown[] = order.map((w) => ({
      id: w.key,
      app: appNameOf(apps, w.at),
      shows: w.shows === undefined ? showsOf(w.at) : w.shows,
      title: itemName(w.at) || w.name || w.title || appFor(w.at).label,
      state: w.hidden ? "minimised" : w.id === front ? "front" : "open",
      opened_by: w.agent ? "agent" : "user",
  }));
  const packagesRef = useRef(packages);
  useEffect(() => {
    packagesRef.current = packages;
    winsRef.current = wins;
    spaceRef.current = space;
    report(shownToAgent);
  });
  useEffect(() => {
    serve({
      open: (opening) => {
        if (opening.kind === "window") {
          const one = winsRef.current.find((w) => w.key === opening.id);
          if (one) setWins((all) => raise(all, one.id));
          return one ? one.key : null;
        }
        const href = hrefOf(opening, packagesRef.current);
        const route = href ? routeOf(new URL(href, window.location.origin)) : null;
        if (route?.kind !== "window") return null;
        const key = newId();
        setWins((all) => {
          const id = Math.max(0, ...all.map((w) => w.id)) + 1;
          const by = opening.by ?? undefined;
          const made = { id, space: spaceFor(all, by), key, agent: true, by, start: route.href, at: route.href, z: 0, hidden: false, title: "" };
          return raise([...all, made], id);
        });
        return key;
      },
      close: (key) => setWins((all) => closing(all, (w) => w.key === key)),
      raise: (key) => {
        const was = [...winsRef.current].sort((a, b) => b.z - a.z).find((w) => !w.hidden && w.space === spaceRef.current)?.key ?? null;
        setWins((all) => {
          const one = all.find((w) => w.key === key);
          return one ? raise(all, one.id) : all;
        });
        return was;
      },
      glance: (key) => setGlance(key === null ? null : (winsRef.current.find((w) => w.key === key)?.space ?? null)),
    });
    return () => serve(null);
  }, []);
  // The focus stays with its workspace: what had it is left there, and has it again when the user is back.
  const kept = useRef(new Map<number, HTMLElement>());
  const left = useRef(space);
  useEffect(() => {
    if (left.current === space) return;
    const on = document.activeElement;
    if (on instanceof HTMLElement && on.closest("[data-os-behind]")) {
      kept.current.set(left.current, on);
      on.blur();
    }
    left.current = space;
    const back = kept.current.get(space);
    if (back?.isConnected) back.focus({ preventScroll: true });
  }, [space]);
  /** What the agent does in a chat, and each chat at work, for the theme's scene. */
  const doing = (chat: string): Doing => (waits.has(chat) ? "waiting" : runs.has(chat) ? "working" : null);
  const shownChats = new Set([talk.id, ...wins.map((w) => w.shows?.startsWith("chat#") ? w.shows.slice("chat#".length) : w.by)]);
  const atWork = processes.map((row): SceneChat => ({ hash: hashOf(row.chat), asked: row.asked, doing: doing(hashOf(row.chat)), windowed: shownChats.has(hashOf(row.chat)) }));
  const running = (href: string) => here.some((w) => appOf(w.at) === appOf(href));
  /** The apps open in a window that the dock has no tile for, one each, in the order they opened. */
  const opened = [...new Map(here.filter((w) => !inSettings(w.at) && !DOCKED.has(appOf(w.at))).map((w) => [appOf(w.at), appFor(w.at)])).values()];
  /** What a dock tile's right click offers for its app: the Library's tile stands for all its places.
   *  A window's own button (`one`) opens, minimises and closes that window. */
  const tileMenu = (href: string, label: string, one?: Win): MenuItem[] => {
    const mine = (w: Win) => w.space === space && (label === "Library" ? PLACES.some((p) => appOf(p.href) === appOf(w.at)) : appOf(w.at) === appOf(href));
    const some = !!one || wins.some(mine);
    const several = wins.filter(mine).length > 1;
    const just = (w: Win) => (one ? w.id === one.id : mine(w));
    return [
      { label: "Open", primary: true, onSelect: () => (one ? focus(one.id) : open(href)) },
      ...(href === "/chats" ? [{ label: "New chat", onSelect: () => go({ kind: "chat", chat: null, hash: "" }) }] : []),
      { label: "New window", onSelect: () => openHref(href, true) },
      ...(some
        ? ([
            "rule",
            ...(one && !several ? [] : [{ label: "Show all windows", onSelect: () => setWins((all) => all.map((w, i) => (mine(w) ? { ...w, hidden: false, z: Math.max(0, ...all.map((o) => o.z)) + 1 + i } : w))) }]),
            { label: "Minimise", onSelect: () => setWins((all) => all.map((w) => (just(w) ? { ...w, hidden: true } : w))) },
            "rule",
            ...(one ? [{ label: "Close", danger: true, onSelect: () => setWins((all) => closing(all, just)) }] : []),
            ...(one && !several ? [] : [{ label: "Close all windows", danger: true, onSelect: () => setWins((all) => closing(all, mine)) }]),
          ] satisfies MenuItem[])
        : []),
    ];
  };

  /** A window's button in the bar, by what is open in it: a file, a chat, else its page. */
  const windowTile = (w: Win, { href, label, Icon }: App, temporary: boolean) => (
    <DockTile
      key={`window-${w.id}`}
      label={label}
      window={{ id: w.id, name: itemName(w.at) || w.name || w.title || label }}
      running
      temporary={temporary}
      front={w.id === front}
      onClick={() => {
        setOver("none");
        focus(w.id);
      }}
      menu={tileMenu(href, label, w)}
    >
      <Icon />
    </DockTile>
  );
  /** The windows of apps the dock does not keep, and the agent's: those the bar gives a button of their own. */
  const unkept = here.filter((w) => w.agent || !KEPT.some((app) => windowOf(app.href) === windowOf(w.at)));
  /** Vasishta's bar: each app the dock keeps, in its place whether open or not, its windows behind it; then every other window in the order it opened. */
  const windows = (
    <Dock>
      {KEPT.map((app) => (
        <DockTile
          key={app.label}
          label={app.label}
          running={here.some((w) => windowOf(w.at) === windowOf(app.href))}
          front={!!frontWin && windowOf(frontWin.at) === windowOf(app.href)}
          onClick={() => open(app.href)}
          menu={tileMenu(app.href, app.label)}
        >
          <app.Icon />
        </DockTile>
      ))}
      {unkept.length ? <span className="mx-1 my-auto h-6 w-px shrink-0 bg-border" aria-hidden /> : null}
      {unkept.map((w) => windowTile(w, appFor(w.at), true))}
    </Dock>
  );
  /** The bar's apps: each window by name from a tablet up, a tab an app on a phone. */
  const dock = named ? windows : (
    <Dock>
      <DockTile
        label="Chats"
        running={running("/chats")}
        front={!!frontWin && appOf(frontWin.at) === "chats"}
        onClick={() => open("/chats")}
        menu={tileMenu("/chats", "Chats")}
      >
        <Icons.Chat />
      </DockTile>
      {DOCK.filter((d) => d.href !== "/admin/settings").map(({ href, label, Icon }) => (
        <DockTile
          key={label}
          label={label}
          running={label === "Library" ? PLACES.some((p) => running(p.href)) : running(href)}
          front={!!frontWin && (label === "Library" ? PLACES.some((p) => appOf(p.href) === appOf(frontWin.at)) : appOf(frontWin.at) === appOf(href))}
          onClick={() => open(href)}
          menu={tileMenu(href, label)}
        >
          <Icon />
        </DockTile>
      ))}
      {/* An app open in a window that has no tile of its own (a file opened in Gallery, Spreadsheet,
          Text Editor…): a tile while it is open, gone when its last window closes. */}
      {opened.map(({ href, label, Icon }) => (
        <DockTile key={href} label={label} running temporary front={!!frontWin && appOf(frontWin.at) === appOf(href)} onClick={() => open(href)} menu={tileMenu(href, label)}>
          <Icon />
        </DockTile>
      ))}
      <span className="mx-1 my-auto h-10 w-px bg-border max-md:hidden" aria-hidden />
      <DockTile
        label="Settings"
        running={here.some((w) => inSettings(w.at))}
        front={!!frontWin && inSettings(frontWin.at)}
        onClick={() => open("/admin/settings")}
        menu={tileMenu("/admin/settings", "Settings")}
      >
        <Icons.Settings />
      </DockTile>
      <DockTile label="Apps" running={false} onClick={() => toggle("apps")}>
        <Icons.AppGrid />
      </DockTile>
    </Dock>
  );
  /** Opens the spotlight: a field in the bar, an icon beside the menu under Vasishta. */
  const search = (
    <Button
      variant="ghost"
      size="sm"
      onClick={() => toggle("spotlight")}
      aria-label="Search or ask (Ctrl K)"
      className="h-7 w-72 justify-start gap-2 rounded-lg border border-border px-2 font-normal text-faint max-lg:w-auto"
    >
      <Icons.Search />
      <span className="max-lg:hidden">Search or ask</span>
      <Kbd className="ml-auto max-lg:hidden">Ctrl K</Kbd>
    </Button>
  );
  /** What the agent is doing: waiting on you, working, installing. */
  const state = (
    <>
      {waiting ? (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            if (tucked && pauses.some((one) => one.key === tucked)) return setTucked(null);
            // A question in a chat's own window is there, not on the desktop.
            const key = waiting.closest("[data-window-key]")?.getAttribute("data-window-key");
            const holding = wins.find((w) => w.key === key);
            if (holding) {
              setSpace(holding.space);
              focus(holding.id);
            } else home();
            waiting.scrollIntoView({ behavior: "smooth", block: "center" });
          }}
          className="gate-arrive ml-1 h-7 shrink-0 rounded-full border border-accent/50 bg-accent/10 px-3 text-foreground hover:bg-accent/15"
        >
          <Icons.NeedsYou className="text-accent" />
          Waiting for you
        </Button>
      ) : (
        <WorkingPill ground={ground} onShow={home} />
      )}
      {install && installAt === "hidden" ? <InstallPill install={install} onShow={() => setPlaced(null)} /> : null}
    </>
  );

  return (
    <DesktopOpen.Provider value={openHref}>
    <DesktopChat.Provider value={openOnDesktop}>
    <RenderWindow.Provider value={openWindow}>
    <div
      data-os-desktop
      data-look={theme.look}
      data-bar={look.bar}
      {...(ownGround ? { "data-os-photo": "" } : photoOf(theme.wallpaper, "full"))}
      data-waiting={waiting ? "" : undefined}
      className="fixed inset-0 z-40 flex flex-col bg-background text-foreground"
    >
      <header data-os-bar className="relative z-[1] flex h-10 shrink-0 items-center gap-1 bg-inset px-2 shadow-bar">
        <span data-bar-start className="contents">
        {/* The mark is the system menu, as the Apple menu is: About first, the overview inside. */}
        <SystemMenu
          who={who?.name ?? null}
          chats={chats}
          onAbout={() => setAbout("about")}
          onOpen={open}
          onChat={(id) => go({ kind: "chat", chat: id, hash: "" })}
          onApps={() => toggle("apps")}
          onCloseAll={() => setWins((all) => closing(all, (w) => w.space === space))}
          onLock={() => setLocked(true)}
        />
        <Numbers all={spaces} at={space} working={working} waiting={waitingIn} onGo={(n) => {
          arrive();
          setSpace(n);
        }} />
        {named ? (
          <>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon-lg" aria-label="Apps" onClick={() => toggle("apps")}>
                  <Icons.AppGrid />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">Apps</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="flex">{search}</span>
              </TooltipTrigger>
              <TooltipContent side="bottom">Search or ask · Ctrl K</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon-lg" aria-label="New chat" onClick={newChat}>
                  <Icons.NewChat />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">New chat · Ctrl Shift O</TooltipContent>
            </Tooltip>
            <span className="mx-1 h-6 w-px shrink-0 bg-border" aria-hidden />
          </>
        ) : null}
        </span>
        {dock}
        {/* Where you are: the window in front, or the chat on the ground. The chat's name is
            its switcher: it opens your chats (history-menu.tsx), New chat first. */}
        {where ? (
          <p className="min-w-0 max-w-80 truncate px-1 text-ui font-medium text-foreground md:hidden" title={where.place || undefined}>
            {where.app}
            {where.place ? <span className="font-normal text-muted-foreground"> · {where.place}</span> : null}
          </p>
        ) : null}
        {named ? null : (
          <>
            <span className="flex-1" />
            {search}
          </>
        )}
        <span data-bar-end className="contents">
        {Scene ? <span ref={setSceneBar} className="contents" /> : null}
        {state}
        <ClockMenu unread={unread} onOpen={open} />
        <UserMenu who={who?.name ?? null} onLock={() => setLocked(true)} onSettings={() => open("/admin/settings")} />
        </span>
      </header>

      <Menu
        items={menuItems}
        label="Desktop"
        only={bare}
      >
      <div ref={ground} className="relative min-h-0 flex-1">
        {/* Between the workspace in view and those behind: a press on the bare desktop ends here. */}
        <span aria-hidden className="absolute inset-0" />
        {/* The console sizes itself to the viewport; on the desktop it fills this ground instead.
            Isolated, so its own sticky header stacks inside the ground, under every window. */}
        <main
          data-os-ground
          data-os-system={ownGround ? "" : undefined}
          data-os-behind={behind(1) ? "" : undefined}
          aria-hidden={behind(1)}
          // A click on the desktop itself brings it forward: every window minimises, none closes,
          // but windows beside the chat stay beside it.
          onPointerDown={() => !tiled.length && wins.some((w) => w.space === 1 && !w.hidden) && setWins(minimised)}
          className={cn(
            "absolute inset-0 isolate flex flex-col transition-[right] duration-300 ease-(--motion-ease) motion-reduce:transition-none max-md:bottom-15 max-md:right-0! [&_.h-dvh]:h-full",
            behind(1) && BEHIND,
          )}
          // The stage's panel takes its width from the chat too, as it does from the windows.
          style={tiled.length ? { right: chatRoom(split ? `${panel}px` : "0px") } : beside}
        >
          {/* The chat on the ground, as the Chats app draws one: it stays mounted under the windows. */}
          <EmbeddedChat key={talk.n} chat={talk.first} models={models} prompt={prompt} onChat={(id) => setTalk((t) => ({ ...t, id }))} />
        </main>

        <span data-os-aura aria-hidden className="z-[5]" />
        {spaces.map((n) => {
          const tiledHere = tiledIn(n);
          return (
            <Space key={n} n={n} behind={behind(n)} style={n === 1 ? beside : undefined}>
              {wins
                .filter((w) => w.space === n)
                .map((w) => (
                  <OsWindow
                    key={w.id}
                    start={w.start}
                    kept={w}
                    goTo={w.goTo}
                    z={w.z}
                    hidden={w.hidden}
                    place={w.id}
                    windowKey={w.key}
                    docked={Boolean(w.agent) && !w.hidden}
                    taken={w.taken}
                    onGive={() => setWins((all) => all.map((o) => (o.id === w.id ? { ...o, taken: false } : o)))}
                    onStop={() => w.by && void fetch(`/api/agent/chats/${encodeURIComponent(w.by)}/stop`, { method: "POST" }).catch(() => null)}
                    agent={w.by && waits.has(w.by) ? "waiting" : w.by && runs.has(w.by) ? "working" : "done"}
                    asked={corner && cornerIn?.id === w.id ? heldIn(corner)?.at : undefined}
                    tiles={tiles && !w.agent}
                    tile={tiledHere.includes(w) ? tileAt(tiledHere.indexOf(w), tiledHere.length, "0px") : undefined}
                    onTake={() => !w.taken && setWins((all) => all.map((o) => (o.id === w.id ? { ...o, taken: true } : o)))}
                    focused={w.id === front}
                    onFocus={() => front !== w.id && setWins((all) => raise(all, w.id))}
                    onTitle={(title) => setWins((all) => (all.some((o) => o.id === w.id && o.title !== title) ? all.map((o) => (o.id === w.id ? { ...o, title } : o)) : all))}
                    onName={(name) => setWins((all) => (all.some((o) => o.id === w.id && o.name !== name) ? all.map((o) => (o.id === w.id ? { ...o, name } : o)) : all))}
                    onShows={(shows) => setWins((all) => (all.some((o) => o.id === w.id && o.shows !== shows) ? all.map((o) => (o.id === w.id ? { ...o, shows } : o)) : all))}
                    onPlace={(at) => setWins((all) => (all.some((o) => o.id === w.id && o.at !== at) ? all.map((o) => (o.id === w.id ? { ...o, at } : o)) : all))}
                    onSnap={(snap) => setWins((all) => (all.some((o) => o.id === w.id && (o.snap ?? "free") !== snap) ? all.map((o) => (o.id === w.id ? { ...o, snap } : o)) : all))}
                    onSpot={(spot) => setWins((all) => all.map((o) => (o.id === w.id ? { ...o, spot } : o)))}
                    onSize={(size) => setWins((all) => all.map((o) => (o.id === w.id ? { ...o, size } : o)))}
                    onHide={() => setWins((all) => all.map((o) => (o.id === w.id ? { ...o, hidden: true } : o)))}
                    onClose={() => setWins((all) => closing(all, (o) => o.id === w.id))}
                    onLeave={onLeave}
                  />
                ))}
            </Space>
          );
        })}

        {Scene ? (
          <Scene
            desk={ground}
            bar={sceneBar}
            covered={!ownGround}
            arrivals={arrivals}
            windows={wins.map((w) => ({ key: w.key, name: itemName(w.at) || w.name || w.title || appFor(w.at).label, app: w.at, space: w.space, hidden: w.hidden, shows: w.shows === undefined ? showsOf(w.at) : w.shows }))}
            spaces={spaces.map((n) => ({ n, doing: waitingIn.has(n) || (n === 1 && talk.id && waits.has(talk.id)) ? "waiting" : working.has(n) || (n === 1 && talk.id && runs.has(talk.id)) ? "working" : null }))}
            space={space}
            running={atWork}
            chats={chats}
            onSpace={setSpace}
            onWindow={(key) => {
              const one = wins.find((w) => w.key === key);
              if (!one) return;
              setSpace(one.space);
              focus(one.id);
            }}
            onOpen={(href) => openHref(href, false)}
          />
        ) : null}

        {install && installAt === "open" ? (
          <InstallWindow
            key={install.key}
            install={install}
            onHide={() => setPlaced({ key: install.key, at: "hidden" })}
            onClose={() => setPlaced({ key: install.key, at: "closed" })}
          />
        ) : null}

        {pause && pauseShown ? <PauseWindow key={pause.key} pause={pause} onHide={() => setTucked(pause.key)} /> : null}
        {corner && corner.key !== tucked ? <PauseCorner key={corner.key} pause={corner} onShow={cornerIn?.space === space ? null : showCorner} onHide={() => setTucked(corner.key)} /> : null}

        <Banner onOpen={open} />

        {over === "activities" ? (
          <Activities
            chat={chat}
            chats={chats}
            wins={here}
            onRaise={(id) => {
              focus(id);
              setOver("none");
            }}
            onHome={() => {
              home();
              setOver("none");
            }}
            onSearch={() => setOver("spotlight")}
            onApps={() => setOver("apps")}
            onClose={() => setOver("none")}
          />
        ) : null}
        {over === "apps" ? (
          <AppGrid
            more={packaged}
            onOpen={open}
            onFresh={(href) => {
              openHref(href, true);
              setOver("none");
            }}
            onClose={() => setOver("none")}
          />
        ) : null}
        {over === "spotlight" ? <Spotlight chats={chats} apps={[...APPS, ...TILE_APPS, ...packaged]} onOpen={open} onClose={() => setOver("none")} /> : null}
        {switching !== null ? <Switcher choices={choices} at={switching % choices.length} /> : null}
      </div>
      </Menu>

      <AboutDialog open={about === "about"} onOpenChange={(o) => setAbout(o ? "about" : "none")} onMakers={() => setAbout("makers")} />
      <MakersDialog open={about === "makers"} onOpenChange={(o) => setAbout(o ? "makers" : "none")} onBack={() => setAbout("about")} />
      <Cursor />
      {locked ? <LockScreen who={who?.name ?? null} username={who?.username ?? null} onUnlock={() => setLocked(false)} /> : null}
    </div>
    </RenderWindow.Provider>
    </DesktopChat.Provider>
    </DesktopOpen.Provider>
  );
}

/** The services pinned to the dock, by their own marks. */
// Read off the app list by address, not appFor: this runs on the server too, where there is no window.
/** The apps Vasishta's bar keeps an icon for, in its order. */
const KEPT: App[] = [{ href: "/chats", label: "Chats", Icon: Icons.Chat }, ...DOCK];
/** Every app the dock already shows a tile for: the chat, its own, and the Library's places. */
const DOCKED = new Set(["chat", "chats", ...[...DOCK, ...PLACES].map((app) => appOf(app.href))]);

/** The dock: the apps in the bar at the foot, a row that scrolls when more are open than fit.
 *  Under the pointer its tiles grow a little, most where it is, as a dock's do; arrow keys walk
 *  it with one tab stop. On a phone it lies along the foot as the tab bar. Still under reduced motion. */
function Dock({ children }: { children: ReactNode }) {
  const nav = useRef<HTMLElement>(null);
  const tiles = () => [...(nav.current?.querySelectorAll<HTMLElement>("[data-dock-tile]") ?? [])];
  const magnify = (event: React.PointerEvent) => {
    if (stillness() || window.matchMedia("(width < 48rem)").matches) return;
    for (const tile of tiles()) {
      const box = tile.getBoundingClientRect();
      // Along the dock's own axis: across it.
      const near = Math.max(0, 1 - Math.abs(event.clientX - (box.left + box.width / 2)) / 120);
      tile.style.scale = String(1 + 0.28 * near);
    }
  };
  const rest = () => tiles().forEach((tile) => (tile.style.scale = ""));
  const walk = (event: React.KeyboardEvent) => {
    const keys = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End"];
    if (!keys.includes(event.key)) return;
    const all = [...(nav.current?.querySelectorAll<HTMLElement>("[data-dock-button]") ?? [])];
    const at = all.indexOf(document.activeElement as HTMLElement);
    const next = event.key === "Home" ? 0 : event.key === "End" ? all.length - 1 : (at + (event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : -1) + all.length) % all.length;
    all[next]?.focus();
    event.preventDefault();
  };
  return (
    <nav
      ref={nav}
      data-os-dock
      aria-label="Dock"
      onPointerMove={magnify}
      onPointerLeave={rest}
      onKeyDown={walk}
      className={cn(
        "scroll-quiet z-20 flex min-w-0 items-center gap-1 border-border max-md:absolute max-md:gap-2 max-md:border max-md:shadow-raised overflow-x-auto md:h-full md:px-1",
        "max-md:translate-x-0 max-md:inset-x-0 max-md:top-auto max-md:bottom-0 max-md:left-0 max-md:translate-y-0 max-md:flex-row max-md:justify-around max-md:rounded-none max-md:border-x-0 max-md:border-b-0 max-md:px-2 max-md:py-2",
      )}
    >
      {children}
    </nav>
  );
}

/** The side of a tile its name shows on: away from the edge the theme keeps the apps at. */
const TIP: Record<Look["bar"], "top" | "bottom" | "right"> = { top: "bottom", foot: "top", dash: "top", left: "right" };

/** One app in the dock: its glyph on a tile, a dot beside it while its window is
 *  open and a longer bar while it is the one in front, its name on hover or focus. */
function DockTile({
  label,
  window: shown,
  running,
  temporary = false,
  front = false,
  onClick,
  menu = [],
  children,
}: {
  label: string;
  /** One window's button rather than its app's: which, and the name written on it. */
  window?: { id: number; name: string };
  running: boolean;
  /** A tile the dock shows only while its app is open: it leaves with the app's last window. */
  temporary?: boolean;
  front?: boolean;
  onClick: () => void;
  menu?: MenuItem[];
  children: ReactNode;
}) {
  const tile = useRef<HTMLSpanElement>(null);
  const { bar } = lookOf(usePrefs().theme.look);
  const said = shown && shown.name !== label ? `${shown.name} · ${label}` : label;
  // In a bar with more apps than fit, the tile of the app that comes to the front scrolls into view.
  useEffect(() => {
    if (front && tile.current?.closest("[data-os-bar]")) (tile.current.closest("[data-dock-window]") ?? tile.current).scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [front]);
  return (
    <Tooltip>
      <Menu items={menu} label={said}>
      <TooltipTrigger asChild>
        <Button
          data-dock-button
          data-dock-window={shown?.id}
          variant="ghost"
          aria-label={said}
          aria-current={front ? "true" : undefined}
          onClick={onClick}
          className="group/tile relative size-14 rounded-[17px] p-0 max-md:size-11 max-md:rounded-[13px] hover:bg-transparent"
        >
          <span
            ref={tile}
            data-dock-tile
            data-dock-temporary={temporary ? "" : undefined}
            data-app={label.toLowerCase().replace(/\s+/g, "-")}
            className={cn(
              "grid size-14 place-items-center rounded-[17px] bg-secondary text-foreground transition-[scale,background-color] duration-200 ease-(--motion-ease) group-hover/tile:bg-wash motion-reduce:transition-none [&_svg]:size-6! max-md:size-11 max-md:rounded-[13px] max-md:[&_svg]:size-5!",
              "origin-bottom",
              running || front ? "text-foreground" : "text-muted-foreground",
            )}
          >
            {children}
          </span>
          {running || front ? (
            <span
              aria-hidden
              data-dock-mark
              className={cn(
                "absolute rounded-full bg-foreground transition-[height,width] duration-200 ease-(--motion-ease)",
                "-bottom-[10px] left-1/2 h-1 -translate-x-1/2",
                front ? "w-4" : "w-1",
                "max-md:top-auto max-md:-bottom-1 max-md:left-1/2 max-md:h-1 max-md:-translate-x-1/2 max-md:translate-y-0",
                front && "max-md:w-4",
              )}
            />
          ) : null}
        </Button>
      </TooltipTrigger>
      </Menu>
      <TooltipContent side={TIP[bar]}>{said}</TooltipContent>
    </Tooltip>
  );
}

const OVERLAY = "absolute inset-0 z-30 overflow-y-auto bg-background/85 px-4 py-9 backdrop-blur-md";

function SearchField({ onSearch }: { onSearch: () => void }) {
  return (
    <Button variant="outline" onClick={onSearch} className="mx-auto h-9 w-full max-w-md justify-start rounded-full bg-field text-faint">
      <Icons.Search />
      Type to search
    </Button>
  );
}

/** Every chat as a workspace along the top, this one's windows below. */
function Activities({
  chat,
  chats,
  wins,
  onRaise,
  onHome,
  onSearch,
  onApps,
  onClose,
}: {
  chat: string | null;
  chats: ChatRow[];
  wins: Win[];
  onRaise: (id: number) => void;
  onHome: () => void;
  onSearch: () => void;
  onApps: () => void;
  onClose: () => void;
}) {
  return (
    <div data-os-system className={OVERLAY}>
      <div className="mx-auto flex max-w-5xl flex-col gap-7">
        <SearchField onSearch={onSearch} />
        <section aria-label="Workspaces" className="flex gap-4 overflow-x-auto pb-1">
          {chats.slice(0, 6).map((row) => (
            <Link key={row.id} href={chatHref(row.id)} onClick={onClose} aria-current={row.id === chat ? "page" : undefined} className="flex w-52 shrink-0 flex-col items-center gap-2 text-xs text-muted-foreground">
              <Workspace current={row.id === chat} />
              <span className="w-full truncate text-center">{row.name}</span>
            </Link>
          ))}
          <Link href="/os" onClick={onClose} className="flex w-52 shrink-0 flex-col items-center gap-2 text-xs text-muted-foreground">
            <span className="grid h-32 w-52 place-items-center rounded-lg border border-dashed border-border text-faint">
              <Icons.NewChat className="size-6" />
            </span>
            New chat
          </Link>
        </section>
        <section aria-label="Windows" className="flex flex-wrap items-end justify-center gap-7">
          <WindowCard title="Chat" app="chats" Icon={Icons.Chat} onClick={onHome} />
          {wins.map((w) => (
            <WindowCard key={w.id} title={w.title || "…"} app={appKeyOf(w.at)} Icon={appFor(w.at).Icon} faded={w.hidden} onClick={() => onRaise(w.id)} />
          ))}
          {/* A phone has no dock, so the app grid opens from here. */}
          <span className="md:hidden">
            <WindowCard title="Apps" app="apps" Icon={Icons.More} onClick={onApps} />
          </span>
        </section>
      </div>
    </div>
  );
}

/** A chat drawn small: the bar, a few lines, the composer. */
function Workspace({ current }: { current: boolean }) {
  return (
    <span className={cn("relative h-32 w-52 overflow-hidden rounded-lg bg-background shadow-card", current ? "ring-2 ring-foreground" : "ring-1 ring-border")}>
      <span className="absolute inset-x-12 top-4 h-1.5 rounded-full bg-secondary" />
      <span className="absolute top-8 right-8 h-1.5 w-20 rounded-full bg-secondary" />
      <span className="absolute top-12 left-10 h-1.5 w-28 rounded-full bg-secondary" />
      <span className="absolute inset-x-8 bottom-3 h-3 rounded-md bg-card" />
    </span>
  );
}

function WindowCard({ title, app, Icon, faded = false, onClick }: { title: string; app: string; Icon: IconType; faded?: boolean; onClick: () => void }) {
  return (
    <Button variant="ghost" onClick={onClick} className={cn("h-auto flex-col gap-2 p-2 font-normal hover:bg-transparent", faded && "text-muted-foreground")}>
      <span className="flex h-40 w-64 flex-col overflow-hidden rounded-lg border border-border bg-card shadow-raised transition-transform duration-150 hover:scale-[1.03] motion-reduce:transition-none">
        <span className="h-4 bg-popover" />
        <span className="flex flex-1 flex-col gap-2 p-3">
          <span className="h-1.5 w-3/4 rounded-full bg-secondary" />
          <span className="h-1.5 w-11/12 rounded-full bg-secondary" />
          <span className="h-1.5 w-1/2 rounded-full bg-secondary" />
        </span>
      </span>
      <span className="flex items-center gap-2 rounded-full bg-card px-2 py-1 text-ui">
        <span data-app-art data-app={app} className="grid size-4 place-items-center text-muted-foreground">
          <Icon className="size-4" />
        </span>
        {title}
      </span>
    </Button>
  );
}

/** Every app, large, over the dimmed desktop, as a desktop's app grid lays them
 *  out: on top a filter over these apps alone (Enter opens the first left), then the chat and every app (the dock's, the
 *  desktop's own, Music and Videos) in name order. A click on the ground closes it. */
/** The Library, as the grid names it: the window over the places. */
const LIBRARY = { href: "/sandbox", label: "Library", Icon: Icons.Library };
/** Apps that only show a file a chat made: they open from that file, not from the grid.
 *  Gallery, Videos and Music have libraries of their own, so they stand in the grid. */
const VIEWERS = ["/text-editor", "/spreadsheet", "/documents", "/slides", "/installer", "/charts"];

function AppGrid({ more, onOpen, onFresh, onClose }: { more: App[]; onOpen: (href: string) => void; onFresh: (href: string) => void; onClose: () => void }) {
  const [typed, setTyped] = useState("");
  const words = typed.trim().toLowerCase();
  const fits = (label: string) => label.toLowerCase().includes(words);
  const apps = [LIBRARY, ...APPS, ...TILE_APPS, ...more]
    .filter((a) => !PLACES.some((p) => appOf(p.href) === appOf(a.href)) || a === LIBRARY)
    .filter((a) => !inSettings(a.href) || a.href === "/admin/settings")
    .filter((a) => !VIEWERS.includes(a.href))
    .filter((a) => fits(a.label))
    .sort((a, b) => a.label.localeCompare(b.label));
  return (
    <div
      data-os-system
      className="absolute inset-0 z-30 overflow-y-auto bg-background/90 px-6 py-6 backdrop-blur-xl transition-opacity duration-200 starting:opacity-0 motion-reduce:transition-none"
      onPointerDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <div className="mx-auto flex max-w-6xl flex-col items-center gap-10" onPointerDown={(event) => event.target === event.currentTarget && onClose()}>
        <form
          className="relative w-full max-w-xl"
          onSubmit={(event) => {
            event.preventDefault();
            if (apps[0]) onOpen(apps[0].href);
          }}
        >
          <Icons.Search className="pointer-events-none absolute top-1/2 left-5 size-5 -translate-y-1/2 text-faint" aria-hidden />
          <Input
            autoFocus
            aria-label="Search apps"
            placeholder="Type to search"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            className="h-11 rounded-full border-border bg-field/80 pl-13 text-read"
          />
        </form>
        <div className="grid w-full grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-x-4 gap-y-6">
          {apps.map(({ href, label, Icon }) => (
            <Menu
              key={href}
              label={label}
              items={[
                { label: "Open", primary: true, onSelect: () => onOpen(href) },
                { label: "New window", onSelect: () => onFresh(href) },
                // An installed package leaves from the installer's window, which shows what goes with it.
                ...(appOf(href).startsWith("apps/")
                  ? ["rule" as const, { label: "Uninstall…", danger: true, onSelect: () => onOpen(`/installer?remove=${href.slice("/apps/".length)}`) }]
                  : []),
              ]}
            >
              <AppIcon label={label} Icon={Icon} onClick={() => onOpen(href)} />
            </Menu>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Every app the same: one tile, one ink, one glyph size, a brand or not. */
function AppIcon({ label, Icon, onClick, ...rest }: { label: string; Icon: IconType; onClick: () => void } & React.ComponentProps<typeof Button>) {
  return (
    <Button {...rest} variant="ghost" onClick={onClick} className="group/app h-auto min-w-0 flex-col gap-3 rounded-2xl px-2 py-4 font-normal hover:bg-wash">
      <span
        data-app-icon
        data-app={label.toLowerCase().replace(/\s+/g, "-")}
        className={cn(
          "grid size-[4.5rem] place-items-center rounded-[1.25rem] bg-secondary text-foreground shadow-raised transition-transform duration-150 ease-(--motion-ease) group-hover/app:scale-105 motion-reduce:transition-none",
        )}
      >
        <Icon className="size-8" />
      </span>
      <span className="w-full truncate text-center text-ui">{label}</span>
    </Button>
  );
}
