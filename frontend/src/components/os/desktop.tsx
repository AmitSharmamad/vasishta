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
// all, the theme the user picked in Settings (lib/prefs.ts Theme), worn as
// data attributes that os.css draws: Slate, Glass over a wallpaper, or
// Parchment lit by a torch on the wall (Torch); the faces and the desktop's
// own pointer and hand (look.ts).
//
// Keys, as on the desktops this one borrows from: Super L locks (lock.tsx),
// ⌘K or Ctrl Space opens the spotlight (spotlight.tsx) in place of the app's
// command palette, which the desktop holds back, Alt Tab switches windows, a
// right click on the ground opens the desktop menu (app/menu.tsx), and the
// dock's Apps tile opens the app grid. Activities opens from the top bar only.
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { ChatRow } from "@/lib/agent";
import type { ModelChoices } from "@/components/chat/console";
import { FILES } from "@/components/chat/render/files";
import { RenderWindow, type OpenWindow } from "@/components/chat/render/session";
import { Icons, type IconType } from "@/lib/icons";
import { showFile, usePanelWidth, useViewer } from "@/lib/viewer";
import { useInstall } from "@/lib/installs";
import { usePrefs } from "@/lib/prefs";
import { usePause } from "@/lib/pauses";
import { openNewChat } from "@/lib/new-chat";
import { NEW, nameOf, useTranscript } from "@/lib/transcript";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { APPS, DOCK, PLACES, TILE_APPS, appFor, inSettings, type App } from "./apps";
import { DEFAULT_APPS, appHref, remember, type AppView } from "./apps/media";
import { appOf, catchLinks, chatHref, routeOf, type Route } from "./links";
import { Banner, WorkingPill, useWaiting } from "./banner";
import { ClockMenu } from "./clock-menu";
import { HistoryMenu } from "./history-menu";
import { LockScreen } from "./lock";
import { useDesktopLook } from "./look";
import { Spotlight } from "./spotlight";
import { Switcher, type Choice } from "./switcher";
import { DesktopOpen } from "./open";
import { Menu, type MenuItem } from "@/components/app/menu";
import { InstallPill, InstallWindow } from "./install-window";
import { usePackages } from "./packages";
import { PauseWindow } from "./pause-window";
import { UserMenu } from "./user-menu";
import { SystemMenu } from "./system-menu";
import { AboutDialog, MakersDialog } from "@/components/vasishta/about";
import { OsWindow } from "./window";
import { RetroEggs } from "./retro";
import { stillness } from "@/lib/appearance";
import { shortcutFor, shortcutOn } from "@/lib/shortcuts";
import { photoOf } from "@/lib/wallpapers";
import type { Snap } from "./snap-layouts";

/** One window: where it opened, where it is now, and an address the desktop last sent it to. */
type Win = { id: number; start: string; at: string; goTo?: { href: string; n: number }; z: number; hidden: boolean; title: string; snap?: Snap };

/** Bring one window to the front, shown. */
function raise(all: Win[], id: number): Win[] {
  const z = Math.max(0, ...all.map((w) => w.z)) + 1;
  return all.map((w) => (w.id === id ? { ...w, z, hidden: false } : w));
}

/** Every window minimised: the chat alone. */
const minimised = (all: Win[]) => all.map((w) => ({ ...w, hidden: true }));

/** What covers the desktop, one at a time. */
type Over = "none" | "activities" | "apps" | "spotlight";

export function Desktop({
  chat,
  chats,
  unread,
  children,
}: {
  chat: string | null;
  chats: ChatRow[];
  unread: number;
  models: ModelChoices | null;
  children: ReactNode;
}) {
  const router = useRouter();
  // The chat on the ground as the address names it now: a new chat takes its id in place.
  const live = useSearchParams().get("chat") ?? chat;
  const named = nameOf(useTranscript(live ?? NEW).entries);
  useDesktopLook();
  const { theme } = usePrefs();
  const ground = useRef<HTMLElement>(null);
  const [wins, setWins] = useState<Win[]>([]);
  const [over, setOver] = useState<Over>("none");
  const [locked, setLocked] = useState(false);
  /** About Vasishta, or its makers, open from the system menu. */
  const [about, setAbout] = useState<"none" | "about" | "makers">("none");
  const [who, setWho] = useState<{ name: string; email: string } | null>(null);
  const [switching, setSwitching] = useState<number | null>(null);
  const switchAt = useRef<number | null>(null);
  const viewer = useViewer();
  const panel = usePanelWidth();
  const split = viewer !== null && !viewer.mini;
  const waiting = useWaiting(ground);
  // The chat's install or uninstall: its window open until hidden or, once done, closed.
  const install = useInstall();
  const [placed, setPlaced] = useState<{ key: string; at: "hidden" | "closed" } | null>(null);
  const installAt = install ? (placed?.key === install.key ? placed.at : "open") : "closed";
  // What the chat waits on you for, as a dialog until hidden; Waiting on you brings it back.
  const pause = usePause();
  const [tucked, setTucked] = useState<string | null>(null);
  const pauseShown = pause !== null && pause.key !== tucked;
  const toggle = (to: Over) => setOver((o) => (o === to ? "none" : to));

  useEffect(() => {
    let alive = true;
    fetch("/api/agent/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((me: { name: string; email: string } | null) => alive && setWho(me))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  // The packages installed, as apps of the grid and the spotlight (packages.ts reads them again when one changes).
  const packages = usePackages();
  const packaged: App[] = packages
    .filter((row) => row.entry)
    .map((row) => ({ href: `/apps/${encodeURIComponent(row.name)}`, label: row.name, Icon: Icons.AppGrid }));

  /** Follow a route: a chat swaps the ground; a page opens in its app's window
   *  (sent there when `follow`, raised as it stands when not), or in a fresh one. */
  const go = useCallback(
    (route: Exclude<Route, { kind: "leave" }>, fresh = false, follow = true) => {
      setOver("none");
      // A fresh chat keeps the path (/os), so it is counted, never pushed: the console remounts on the count.
      if (route.kind === "chat") return route.chat ? router.push(chatHref(route.chat, route.hash)) : openNewChat(router, route.draft);
      const app = appOf(route.href);
      setWins((all) => {
        // The Library's places are one window, as a file manager's are, and so are
        // Settings' pages: each walks between them.
        const group = (a: string) => (PLACES.some((p) => appOf(p.href) === a) ? "library" : inSettings(`/${a}`) ? "settings" : a);
        const open = fresh ? undefined : all.find((w) => group(appOf(w.at)) === group(app));
        if (open) {
          const sent = follow && open.at !== route.href ? { href: route.href, n: (open.goTo?.n ?? 0) + 1 } : open.goTo;
          return raise(all.map((w) => (w.id === open.id ? { ...w, goTo: sent } : w)), open.id);
        }
        const id = Math.max(0, ...all.map((w) => w.id)) + 1;
        return raise([...all, { id, start: route.href, at: route.href, z: 0, hidden: false, title: "" }], id);
      });
    },
    [router],
  );
  /** An app from the dock, the grid or a menu: its window as it stands, or a new one at `href`. */
  const open = (href: string) => {
    const route = routeOf(new URL(href, window.location.origin));
    if (route.kind !== "leave") go(route, false, false);
  };
  const onLeave = useCallback((route: Exclude<Route, { kind: "leave" }>, fresh: boolean) => go(route, fresh), [go]);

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

  // A chat staging a YouTube video or a Google map: on the desktop it plays in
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
  const home = () => setWins(minimised);

  const order = [...wins].sort((a, b) => b.z - a.z);
  const choices: Choice[] = [
    ...order.filter((w) => !w.hidden).map((w) => ({ key: String(w.id), title: w.title || "…", Icon: appFor(w.at).Icon })),
    { key: "chat", title: "Chat", Icon: Icons.Chat },
    ...order.filter((w) => w.hidden).map((w) => ({ key: String(w.id), title: w.title || "…", Icon: appFor(w.at).Icon })),
  ];
  const choicesRef = useRef(choices);
  useEffect(() => {
    choicesRef.current = choices;
  });

  useEffect(() => catchLinks(window, go), [go]);
  // An app asked for in the address (/os?open=/help, F1 from another page) opens once, then leaves the address.
  useEffect(() => {
    const url = new URL(window.location.href);
    const at = url.searchParams.get("open");
    if (!at?.startsWith("/")) return;
    url.searchParams.delete("open");
    window.history.replaceState(null, "", `${url.pathname}${url.search}`);
    const route = routeOf(new URL(at, window.location.origin));
    // On the next tick: the window opens as an answer to the address, not inside the effect's own render.
    if (route.kind === "window") setTimeout(() => go(route, false, true), 0);
  }, [go]);
  useEffect(() => {
    // The desktop's shortcuts, from the one list (lib/shortcuts.ts), each asked at the press
    // whether it's on: the app's own (Settings, New chat, Help) open here, as windows or a
    // fresh chat; the apps follow the dock's order (Alt 1…5, Alt 0 all of them).
    const APP_KEYS: Record<string, string> = {
      "app-library": "/memories",
      "app-terminal": "/terminal",
      "app-github": "/github",
      "app-slack": "/slack",
      settings: "/admin/settings",
      help: "/help",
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
        switchAt.current = ((switchAt.current ?? 0) + (event.shiftKey ? n - 1 : 1)) % n;
        setSwitching(switchAt.current);
      } else if (shortcut.id === "app-chat") {
        event.preventDefault();
        home();
      } else if (shortcut.id === "new-chat") {
        event.preventDefault();
        home();
        router.push(chatHref(null));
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
        if (pick?.key === "chat") setWins(minimised);
        else if (pick) setWins((all) => raise(all, Number(pick.key)));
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
  }, [go, router]);

  /** A right click on the ground itself, never on what the chat holds. */
  const bare = (target: Element) => !target.closest("a, button, pre, code, [data-os-window], [data-os-dock]");
  const menuItems: MenuItem[] = [
    { label: "New chat", Icon: Icons.NewChat, onSelect: () => openNewChat(router) },
    { label: "Open Files", Icon: Icons.Folder, onSelect: () => open("/memories") },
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

  const frontWin = order.find((w) => !w.hidden);
  // The top bar's "where": the window in front by its app and page, or the chat on the ground.
  const where = frontWin
    ? PLACES.some((p) => appOf(p.href) === appOf(frontWin.at))
      ? { app: "Library", place: frontWin.title || appFor(frontWin.at).label }
      : inSettings(frontWin.at)
        ? { app: "Settings", place: frontWin.title && frontWin.title !== "Settings" ? frontWin.title : "" }
        : { app: appFor(frontWin.at).label, place: frontWin.title && frontWin.title !== appFor(frontWin.at).label ? frontWin.title : "" }
    : { app: "Chat", place: named || (live && chats.find((row) => row.id === live)?.name) || "New chat" };
  const front = frontWin?.id;
  const focus = (id: number) => setWins((all) => raise(all, id));
  const running = (href: string) => wins.some((w) => appOf(w.at) === appOf(href));
  /** The apps open in a window that the dock has no tile for, one each, in the order they opened. */
  const opened = [...new Map(wins.filter((w) => !inSettings(w.at) && !DOCKED.has(appOf(w.at))).map((w) => [appOf(w.at), appFor(w.at)])).values()];
  /** What a dock tile's right click offers for its app: the Library's tile stands for all its places. */
  const tileMenu = (href: string, label: string): MenuItem[] => {
    const mine = (w: Win) => (label === "Library" ? PLACES.some((p) => appOf(p.href) === appOf(w.at)) : appOf(w.at) === appOf(href));
    const some = wins.some(mine);
    return [
      { label: "Open", primary: true, onSelect: () => open(href) },
      { label: "New window", onSelect: () => openHref(href, true) },
      ...(some
        ? ([
            "rule",
            { label: "Show all windows", onSelect: () => setWins((all) => all.map((w, i) => (mine(w) ? { ...w, hidden: false, z: Math.max(0, ...all.map((o) => o.z)) + 1 + i } : w))) },
            { label: "Minimise", onSelect: () => setWins((all) => all.map((w) => (mine(w) ? { ...w, hidden: true } : w))) },
            "rule",
            { label: "Close all windows", danger: true, onSelect: () => setWins((all) => all.filter((w) => !mine(w))) },
          ] satisfies MenuItem[])
        : []),
    ];
  };

  return (
    <DesktopOpen.Provider value={openHref}>
    <div
      data-os-desktop
      data-look={theme.palette === "jarvis" ? "jarvis" : theme.look}
      data-wallpaper={theme.wallpaper}
      data-hue={theme.hue}
      data-blur={theme.blur}
      data-contents={theme.contents}
      data-light={theme.light}
      data-scanlines={theme.scanlines}
      data-face={theme.face}
      {...photoOf(theme.wallpaper, "full")}
      data-waiting={waiting ? "" : undefined}
      className="fixed inset-0 z-40 flex flex-col bg-background text-foreground"
    >
      <header data-os-bar className="flex h-10 shrink-0 items-center gap-1 bg-inset px-2 shadow-bar">
        {/* The mark is the system menu, as the Apple menu is: About first, the overview inside. */}
        <SystemMenu
          who={who?.name ?? null}
          chats={chats}
          onAbout={() => setAbout("about")}
          onOpen={open}
          onChat={(id) => {
            home();
            router.push(chatHref(id));
          }}
          onApps={() => toggle("apps")}
          onOverview={() => toggle("activities")}
          onCloseAll={() => setWins([])}
          onLock={() => setLocked(true)}
        />
        {/* Where you are: the window in front, or the chat on the ground. The chat's name is
            its switcher: it opens your chats (history-menu.tsx), New chat first. */}
        {frontWin ? (
          <p className="min-w-0 max-w-80 truncate px-1 text-ui font-medium text-foreground" title={where.place || undefined}>
            {where.app}
            {where.place ? <span className="font-normal text-muted-foreground"> · {where.place}</span> : null}
          </p>
        ) : (
          <HistoryMenu
            chat={live}
            chats={chats}
            label={
              <>
                {where.app}
                {where.place ? <span className="font-normal text-muted-foreground"> · {where.place}</span> : null}
              </>
            }
          />
        )}
        {waiting ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              if (pause && !pauseShown) return setTucked(null);
              home();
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
        <span className="flex-1" />
        <Button
          variant="ghost"
          size="sm"
          onClick={() => toggle("spotlight")}
          aria-label="Search or ask (Ctrl K)"
          className="h-7 w-72 justify-start gap-2 rounded-lg border border-border px-2.5 font-normal text-faint max-lg:w-auto"
        >
          <Icons.Search />
          <span className="max-lg:hidden">Search or ask</span>
          <Kbd className="ml-auto max-lg:hidden">Ctrl K</Kbd>
        </Button>
        <ClockMenu unread={unread} onOpen={open} />
        <UserMenu who={who?.name ?? null} onLock={() => setLocked(true)} onSettings={() => open("/admin/settings")} />
      </header>

      <Menu items={menuItems} label="Desktop" only={bare}>
      <div className="relative min-h-0 flex-1">
        <Dock>
          <DockTile
            label="New chat"
            running
            front={!frontWin}
            onClick={() => {
              home();
              openNewChat(router);
            }}
            menu={[
              { label: "New chat", primary: true, onSelect: () => (home(), openNewChat(router)) },
              { label: "Show desktop", onSelect: home },
            ]}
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
          {PINNED.map(({ href, label, Icon }) => (
            <DockTile key={label} label={label} running={running(href)} front={!!frontWin && appOf(frontWin.at) === appOf(href)} onClick={() => open(href)} menu={tileMenu(href, label)}>
              <Icon />
            </DockTile>
          ))}
          {/* An app open in a window that has no tile of its own (a file opened in Preview, Spreadsheet,
              Text Editor…): a tile while it is open, gone when its last window closes. */}
          {opened.map(({ href, label, Icon }) => (
            <DockTile key={href} label={label} running front={!!frontWin && appOf(frontWin.at) === appOf(href)} onClick={() => open(href)} menu={tileMenu(href, label)}>
              <Icon />
            </DockTile>
          ))}
          <span className="mx-auto my-1 h-px w-7 bg-border max-md:hidden" aria-hidden />
          <DockTile
            label="Settings"
            running={wins.some((w) => inSettings(w.at))}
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

        {/* The console sizes itself to the viewport; on the desktop it fills this ground instead.
            Isolated, so its own sticky header stacks inside the ground, under every window. */}
        <main
          ref={ground}
          data-os-ground
          // A click on the desktop itself brings it forward: every window minimises, none closes.
          onPointerDown={() => wins.some((w) => !w.hidden) && home()}
          className="absolute inset-y-0 right-0 left-20 isolate transition-[left,right] duration-300 ease-(--motion-ease) motion-reduce:transition-none [&_.h-dvh]:h-full max-md:bottom-15 max-md:left-0! max-md:right-0!"
          // The chat gives way to what sits beside it: the stage's panel, or a window snapped to a
          // half (its column, past the dock, is the windows' layer's: 100% less the dock's 5rem).
          style={
            split
              ? { right: panel }
              : wins.some((w) => !w.hidden && w.snap === "right")
                ? { right: "calc((100% - 5rem) / 2)" }
                : wins.some((w) => !w.hidden && w.snap === "left")
                  ? { left: "calc(5rem + (100% - 5rem) / 2)" }
                  : undefined
          }
        >
          <RenderWindow.Provider value={openWindow}>{children}</RenderWindow.Provider>
        </main>

        <span data-os-aura aria-hidden className="z-[5]" />
        <div className="pointer-events-none absolute inset-y-0 right-0 left-20 z-10 isolate max-md:bottom-15 max-md:left-0 [&>*]:pointer-events-auto">
          {wins.map((w) => (
            <OsWindow
              key={w.id}
              start={w.start}
              goTo={w.goTo}
              z={w.z}
              hidden={w.hidden}
              place={w.id}
              focused={w.id === front}
              onFocus={() => front !== w.id && focus(w.id)}
              onTitle={(title) => setWins((all) => (all.some((o) => o.id === w.id && o.title !== title) ? all.map((o) => (o.id === w.id ? { ...o, title } : o)) : all))}
              onPlace={(at) => setWins((all) => (all.some((o) => o.id === w.id && o.at !== at) ? all.map((o) => (o.id === w.id ? { ...o, at } : o)) : all))}
              onSnap={(snap) => setWins((all) => (all.some((o) => o.id === w.id && (o.snap ?? "free") !== snap) ? all.map((o) => (o.id === w.id ? { ...o, snap } : o)) : all))}
              onHide={() => setWins((all) => all.map((o) => (o.id === w.id ? { ...o, hidden: true } : o)))}
              onClose={() => setWins((all) => all.filter((o) => o.id !== w.id))}
              onLeave={onLeave}
            />
          ))}
        </div>

        {install && installAt === "open" ? (
          <InstallWindow
            key={install.key}
            install={install}
            onHide={() => setPlaced({ key: install.key, at: "hidden" })}
            onClose={() => setPlaced({ key: install.key, at: "closed" })}
          />
        ) : null}

        {pause && pauseShown ? <PauseWindow key={pause.key} pause={pause} onHide={() => setTucked(pause.key)} /> : null}

        <Banner onOpen={open} />

        {over === "activities" ? (
          <Activities
            chat={chat}
            chats={chats}
            wins={wins}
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
            onHome={() => {
              home();
              setOver("none");
            }}
            onClose={() => setOver("none")}
          />
        ) : null}
        {over === "spotlight" ? <Spotlight chats={chats} apps={[...APPS, ...TILE_APPS, ...packaged]} onOpen={open} onClose={() => setOver("none")} /> : null}
        {switching !== null ? <Switcher choices={choices} at={switching % choices.length} /> : null}
      </div>
      </Menu>

      {theme.palette !== "jarvis" && theme.look === "parchment" && theme.light !== "daylight" ? <Torch /> : null}
      {theme.palette !== "jarvis" && theme.look === "retro" ? <RetroEggs /> : null}
      <AboutDialog open={about === "about"} onOpenChange={(o) => setAbout(o ? "about" : "none")} onMakers={() => setAbout("makers")} />
      <MakersDialog open={about === "makers"} onOpenChange={(o) => setAbout(o ? "makers" : "none")} onBack={() => setAbout("about")} />
      {locked ? <LockScreen who={who?.name ?? null} email={who?.email ?? null} onUnlock={() => setLocked(false)} /> : null}
    </div>
    </DesktopOpen.Provider>
  );
}

/** Parchment's torch: a mashaal in its iron bracket on the wall beside the dock,
 *  with its flame, embers and soot. Every part, and the light it throws over
 *  the desktop, is drawn by os.css; it only ever looks, never takes a click. */
function Torch() {
  return (
    <div data-os-torch aria-hidden>
      <span data-part="smoke" />
      <span data-part="embers">
        <i />
        <i />
        <i />
        <i />
        <i />
        <i />
      </span>
      <span data-part="staff">
        <span data-part="shaft" />
        <span data-part="bracket" />
        <span data-part="flame" />
      </span>
    </div>
  );
}

/** The services pinned to the dock, by their own marks. */
// Read off the app list by address, not appFor: this runs on the server too, where there is no window.
const PINNED = TILE_APPS.filter((app) => app.href === "/github" || app.href === "/slack");
/** Every app the dock already shows a tile for: the chat, its own, the pinned, and the Library's places. */
const DOCKED = new Set(["chat", ...[...DOCK, ...PINNED, ...PLACES].map((app) => appOf(app.href))]);

/** The dock: a slim column floating at the left edge, so the bottom stays the
 *  composer's. Under the pointer its tiles grow a little, most where it is, as
 *  a dock's do; arrow keys walk it with one tab stop. On a phone it lies along
 *  the foot as the tab bar. Still under reduced motion. */
function Dock({ children }: { children: ReactNode }) {
  const nav = useRef<HTMLElement>(null);
  const tiles = () => [...(nav.current?.querySelectorAll<HTMLElement>("[data-dock-tile]") ?? [])];
  const magnify = (event: React.PointerEvent) => {
    if (stillness() || window.matchMedia("(width < 48rem)").matches) return;
    for (const tile of tiles()) {
      const box = tile.getBoundingClientRect();
      const near = Math.max(0, 1 - Math.abs(event.clientY - (box.top + box.height / 2)) / 120);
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
        "absolute top-1/2 left-2.5 z-20 flex -translate-y-1/2 flex-col items-center gap-1.5 rounded-[22px] border border-border bg-popover/95 p-2 shadow-raised",
        "max-md:inset-x-0 max-md:top-auto max-md:bottom-0 max-md:left-0 max-md:translate-y-0 max-md:flex-row max-md:justify-around max-md:rounded-none max-md:border-x-0 max-md:border-b-0 max-md:px-2 max-md:py-1.5",
      )}
    >
      {children}
    </nav>
  );
}

/** One app in the dock: its glyph on a tile, a dot beside it while its window is
 *  open and a longer bar while it is the one in front, its name on hover or focus. */
function DockTile({
  label,
  running,
  front = false,
  onClick,
  menu = [],
  children,
}: {
  label: string;
  running: boolean;
  front?: boolean;
  onClick: () => void;
  menu?: MenuItem[];
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <Menu items={menu} label={label}>
      <TooltipTrigger asChild>
        <Button
          data-dock-button
          variant="ghost"
          aria-label={label}
          aria-current={front ? "true" : undefined}
          onClick={onClick}
          className="group/tile relative size-11 rounded-[13px] p-0 hover:bg-transparent"
        >
          <span
            data-dock-tile
            className={cn(
              "grid size-11 origin-left place-items-center rounded-[13px] bg-secondary text-foreground transition-[scale,background-color] duration-200 ease-(--motion-ease) group-hover/tile:bg-wash motion-reduce:transition-none [&_svg]:size-5!",
              "max-md:origin-bottom",
              running || front ? "text-foreground" : "text-muted-foreground",
            )}
          >
            {children}
          </span>
          {running || front ? (
            <span
              aria-hidden
              className={cn(
                "absolute top-1/2 -left-[7px] w-1 -translate-y-1/2 rounded-full bg-foreground transition-[height] duration-200 ease-(--motion-ease)",
                front ? "h-4" : "h-1",
                "max-md:top-auto max-md:-bottom-1 max-md:left-1/2 max-md:h-1 max-md:-translate-x-1/2 max-md:translate-y-0",
                front && "max-md:w-4",
              )}
            />
          ) : null}
        </Button>
      </TooltipTrigger>
      </Menu>
      <TooltipContent side="right">{label}</TooltipContent>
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
    <div className={OVERLAY}>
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
              <Icons.Add className="size-6" />
            </span>
            New chat
          </Link>
        </section>
        <section aria-label="Windows" className="flex flex-wrap items-end justify-center gap-7">
          <WindowCard title="Chat" Icon={Icons.Chat} onClick={onHome} />
          {wins.map((w) => (
            <WindowCard key={w.id} title={w.title || "…"} Icon={appFor(w.at).Icon} faded={w.hidden} onClick={() => onRaise(w.id)} />
          ))}
          {/* A phone has no dock, so the app grid opens from here. */}
          <span className="md:hidden">
            <WindowCard title="Apps" Icon={Icons.More} onClick={onApps} />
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

function WindowCard({ title, Icon, faded = false, onClick }: { title: string; Icon: IconType; faded?: boolean; onClick: () => void }) {
  return (
    <Button variant="ghost" onClick={onClick} className={cn("h-auto flex-col gap-2.5 p-2 font-normal hover:bg-transparent", faded && "text-muted-foreground")}>
      <span className="flex h-40 w-64 flex-col overflow-hidden rounded-lg border border-border bg-card shadow-raised transition-transform duration-150 hover:scale-[1.03] motion-reduce:transition-none">
        <span className="h-4 bg-popover" />
        <span className="flex flex-1 flex-col gap-1.5 p-3">
          <span className="h-1.5 w-3/4 rounded-full bg-secondary" />
          <span className="h-1.5 w-11/12 rounded-full bg-secondary" />
          <span className="h-1.5 w-1/2 rounded-full bg-secondary" />
        </span>
      </span>
      <span className="flex items-center gap-2 rounded-full bg-card px-2.5 py-1 text-ui">
        <Icon className="size-4 text-muted-foreground" />
        {title}
      </span>
    </Button>
  );
}

/** Every app, large, over the dimmed desktop, as a desktop's app grid lays them
 *  out: on top a filter over these apps alone (Enter opens the first left), then the chat and every app (the dock's, the
 *  desktop's own, Music, Videos, YouTube and Maps) in name order. A click on the ground closes it. */
/** The Library, as the grid names it: the window over the places. */
const LIBRARY = { href: "/memories", label: "Library", Icon: Icons.Library };
/** Apps that only show a file a chat made: they open from that file, not from the grid. */
const VIEWERS = ["/preview", "/text-editor", "/spreadsheet", "/videos", "/music", "/installer"];

function AppGrid({ more, onOpen, onFresh, onHome, onClose }: { more: App[]; onOpen: (href: string) => void; onFresh: (href: string) => void; onHome: () => void; onClose: () => void }) {
  const [typed, setTyped] = useState("");
  const words = typed.trim().toLowerCase();
  const fits = (label: string) => label.toLowerCase().includes(words);
  const apps = [LIBRARY, ...APPS, ...TILE_APPS, ...more]
    .filter((a) => !PLACES.some((p) => appOf(p.href) === appOf(a.href)) || a === LIBRARY)
    .filter((a) => !inSettings(a.href) || a.href === "/admin/settings")
    .filter((a) => !VIEWERS.includes(a.href))
    .filter((a) => fits(a.label))
    .sort((a, b) => a.label.localeCompare(b.label));
  const chat = fits("Chat");
  return (
    <div
      className="absolute inset-0 z-30 overflow-y-auto bg-background/70 px-6 py-6 backdrop-blur-xl transition-opacity duration-200 starting:opacity-0 motion-reduce:transition-none"
      onPointerDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <div className="mx-auto flex max-w-6xl flex-col items-center gap-10" onPointerDown={(event) => event.target === event.currentTarget && onClose()}>
        <form
          className="relative w-full max-w-xl"
          onSubmit={(event) => {
            event.preventDefault();
            if (chat) onHome();
            else if (apps[0]) onOpen(apps[0].href);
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
          {chat ? <AppIcon label="Chat" Icon={Icons.Chat} onClick={onHome} /> : null}
          {apps.map(({ href, label, Icon }) => (
            <Menu
              key={href}
              label={label}
              items={[
                { label: "Open", primary: true, onSelect: () => onOpen(href) },
                { label: "New window", onSelect: () => onFresh(href) },
                // An installed package leaves from the installer's window, which shows what goes with it.
                ...(appOf(href).startsWith("apps/")
                  ? ["rule" as const, { label: "Uninstall…", danger: true, onSelect: () => onOpen(`/installer?remove=${encodeURIComponent(label)}`) }]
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
