"use client";

// One window on the desktop: a page of the app drawn in place (app/os/actions)
// under a title bar that drags it, with back, forward, minimise, maximise and
// close; its corner resizes it. Dragged to the top edge it fills the desktop,
// to the right edge it sits beside the chat, to the left it takes that half,
// the preview naming where it will land; resting on Maximise offers the same
// places as snap layouts (snap-layouts.tsx). It opens with a short
// rise and dims its title bar while another window has the focus.
//
// The window is its own little browser, as a file manager's window is: it
// keeps its own address and history, and the page inside reads that address
// and steers it, through the same router hooks it uses on its own route, so
// its links, filters and refreshes stay in the window, into any app. The path
// bar names where it is (the app, then the page), each step a way back up;
// Alt ← → walk the history and Alt ↑ goes up to the app. A chat's link goes
// out to the desktop; a Ctrl or middle click opens a fresh window. On a phone
// a window fills the screen. Inside, every page wears the app's frame
// (frame.tsx): its places, its toolbar, its content.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { stillness } from "@/lib/appearance";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
  NavigationPromisesContext,
  PathnameContext,
  SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { show } from "@/app/os/actions";
import { Icons } from "@/lib/icons";
import { usePrefs } from "@/lib/prefs";
import { cn } from "@/lib/utils";
import { Working } from "@/components/motion";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState } from "@/components/app/empty-state";
import { SkeletonBody } from "@/components/app/page-skeleton";
import { Menu, copyItem, type MenuItem } from "@/components/app/menu";
import { DesktopApp, type DesktopAppData } from "./apps/desktop-app";
import { appFor, frameFor, inSettings, windowOf } from "./apps";
import { WindowFrame } from "./frame";
import { appOf, catchLinks, routeOf, type Route } from "./links";
import { DesktopOpen, WindowName, WindowShows, linkTo } from "./open";
import { lookOf } from "@/themes";
import { SNAP_NAMES, SnapLayouts, placesOf, type Snap } from "./snap-layouts";

type Shown = ({ title: string } & ({ page: ReactNode } | { app: DesktopAppData })) | null | "error";

/** Where a free window's corner stands on the desktop, and how large its user made it. */
export type Spot = { x: number; y: number };
export type Size = { width: number; height: number };

/** How close to an edge a drag ends to snap there. */
const EDGE = 12;

/** A docked window's place: the whole of its workspace, 12px from its edges. */
const DOCKED = { top: 12, right: 12, bottom: 12, left: 12 };

const SNAPPED: Record<Exclude<Snap, "free">, string> = {
  // Full screen fills the desktop edge to edge (square, no edge): the whole space is the work.
  // Half of it keeps an 8px gap and its corners, so two halves still read as two windows.
  max: "inset-0 rounded-none border-0",
  left: "inset-y-2 left-2 w-[calc(50%-12px)] rounded-[16px]",
  right: "inset-y-2 right-2 w-[calc(50%-12px)] rounded-[16px]",
};


/** The app an address shows, by the name its dock tile and icon wear (data-app): the Library's
 *  places and Settings' pages are their app's; any other app is its label in kebab case. */
export function appKeyOf(href: string): string {
  const win = windowOf(href);
  if (win === "library") return "library";
  if (inSettings(href)) return "settings";
  return appFor(href).label.toLowerCase().replace(/\s+/g, "-");
}

/** The dock tile a window comes from and goes back to, when the dock shows one: the window's own
 *  (Vasishta's bar), or its app's. */
const tileOf = (key: string, place: number) =>
  document.querySelector<HTMLElement>(`[data-dock-window="${place}"] [data-dock-tile]`) ?? document.querySelector<HTMLElement>(`[data-os-dock] [data-dock-tile][data-app="${key}"]`);

/** Whether a window at `here` walks to `route` itself: its own app's address, or its group's
 *  (apps.ts windowOf). Another app's address opens in that app's window instead. */
function owns(here: string, route: Route): route is Extract<Route, { kind: "window" }> {
  return route.kind === "window" && windowOf(route.href) === windowOf(here);
}

export function OsWindow({
  start,
  kept = {},
  goTo,
  z,
  hidden,
  place,
  windowKey,
  docked = false,
  taken = false,
  tiles,
  tile,
  onTake,
  onGive,
  onStop,
  agent = "done",
  asked,
  focused,
  onFocus,
  onTitle,
  onName,
  onShows,
  onPlace,
  onSnap,
  onSpot,
  onSize,
  onHide,
  onClose,
  onLeave,
}: {
  /** The address it opens on. */
  start: string;
  /** Where it stood before a reload, read once as it opens; a new window has none. */
  kept?: { spot?: Spot; size?: Size; snap?: Snap };
  /** An address the desktop sends it to, in place; `n` counts the sends. */
  goTo?: { href: string; n: number };
  z: number;
  hidden: boolean;
  /** Its place in the cascade, so new windows do not stack exactly. */
  place: number;
  /** What the agent names it by (atty/windows.ts). */
  windowKey: string;
  /** Opened by the agent: it fills the agent's workspace, its title bar says what the agent does. */
  docked?: boolean;
  /** Docked, and the user has taken it over: the agent's hands stay out of it. */
  taken?: boolean;
  /** Windows stand side by side beside the chat (tiles.ts), so this one is not dragged or sized by hand. */
  tiles: boolean;
  /** Its place among them; none while it fills the desktop. */
  tile?: CSSProperties;
  /** The user's own press inside a docked window. */
  onTake?: () => void;
  /** The window given back to the agent. */
  onGive?: () => void;
  /** The turn of the chat that opened it, ended. */
  onStop?: () => void;
  /** What that chat does now: its turn runs, it waits on the user, or neither. */
  agent?: "working" | "waiting" | "done";
  /** Where in the window a click waits for the user's say, from its corner. */
  asked?: { x: number; y: number };
  focused: boolean;
  onFocus: () => void;
  onTitle: (title: string) => void;
  /** What its page says is open in it (open.ts WindowName). */
  onName: (name: string) => void;
  /** What its page says it shows, as a pointer (open.ts WindowShows). */
  onShows: (pointer: string | null) => void;
  /** Where it is now, each time that changes. */
  onPlace: (href: string) => void;
  /** Where it sits, each time that changes, so the chat can give way to a window beside it. */
  onSnap: (snap: Snap) => void;
  /** Where a drag left it. */
  onSpot: (spot: Spot) => void;
  /** The size its corner was dragged to. */
  onSize: (size: Size) => void;
  onHide: () => void;
  onClose: () => void;
  /** A link to a chat, or one asked for in a fresh window: the desktop's to follow. */
  onLeave: (route: Exclude<Route, { kind: "leave" }>, fresh: boolean, windowKey: string) => void;
}) {
  const { Minimise } = lookOf(usePrefs().theme.look).controls ?? Icons;
  const box = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  // A window grows out of its app's dock tile and goes back into it (causality: it comes from
  // what was clicked). Every open app has a tile: the dock's own, or the one it adds while the app
  // is open (desktop.tsx), which exists once this window's commit lands, so the flight is decided
  // then. An app without one rises in place; reduced motion skips both.
  const tileKey = appKeyOf(start);
  const fly = (back: boolean): Promise<unknown> => {
    const el = box.current;
    // A flight already under way, or a window held at its tile, is let go first, so the window is
    // measured where it rests and never stays at the tile.
    el?.getAnimations().forEach((animation) => animation.cancel());
    // A page in the background does not animate (the browser pauses it): no flight there, nor in a workspace behind.
    if (!el || stillness() || document.visibilityState !== "visible" || el.closest("[data-os-behind]")) return Promise.resolve();
    const tile = tileOf(tileKey, place);
    if (!tile) {
      if (back) return Promise.resolve();
      return el.animate([{ transform: "translateY(12px) scale(0.94)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 300, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }).finished.catch(() => {});
    }
    const from = tile.getBoundingClientRect();
    const to = el.getBoundingClientRect();
    const away = {
      transform: `translate(${from.left + from.width / 2 - (to.left + to.width / 2)}px, ${from.top + from.height / 2 - (to.top + to.height / 2)}px) scale(0.12)`,
      opacity: 0,
    };
    const here = { transform: "none", opacity: 1 };
    const duration = back ? 320 : 480;
    const flight = el
      // Going back, the window holds at the tile until it is hidden, so it never flashes back in between.
      .animate(back ? [here, away] : [away, here], { duration, easing: back ? "cubic-bezier(0.65, 0, 0.35, 1)" : "cubic-bezier(0.22, 1, 0.36, 1)", fill: back ? "forwards" : "none" })
      .finished.catch(() => {});
    // Never wait on a flight longer than it lasts: minimise must land even if the animation stalls.
    return Promise.race([flight, new Promise((done) => setTimeout(done, duration + 120))]);
  };
  const hide = () => void fly(true).then(onHide);
  // Closing is not minimising: the window fades and shrinks where it is. When it was its app's
  // last window, the app's temporary dock tile shrinks out with it, so it leaves rather than
  // blinks away. Chats' last window only hides (desktop.tsx), so it goes into its tile, as a
  // minimise does.
  const close = () => {
    const el = box.current;
    const last = document.querySelectorAll(`[data-os-window][data-window-app="${tileKey}"]`).length <= 1;
    if (tileKey === "chats" && last) return hide();
    if (!el || stillness() || document.visibilityState !== "visible") return onClose();
    el.getAnimations().forEach((animation) => animation.cancel());
    const timing = { duration: 160, easing: "cubic-bezier(0.65, 0, 0.35, 1)", fill: "forwards" as const };
    const out = [el.animate([{ transform: "none", opacity: 1 }, { transform: "scale(0.96)", opacity: 0 }], timing).finished];
    const tile = tileOf(tileKey, place);
    // A window's own button leaves with it, whether or not it was the last.
    const button = tile?.closest<HTMLElement>("[data-dock-window]");
    if ((last || button) && tile?.hasAttribute("data-dock-temporary")) {
      out.push((button ?? tile).animate([{ transform: "none", opacity: 1 }, { transform: "scale(0.4)", opacity: 0 }], { ...timing, duration: 200 }).finished);
    }
    void Promise.race([Promise.all(out).catch(() => {}), new Promise((done) => setTimeout(done, 320))]).then(onClose);
  };
  const wasHidden = useRef(hidden);
  // Opening, and coming back from the dock: out of the tile.
  useLayoutEffect(() => {
    void fly(false);
    // Once, as the window opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useLayoutEffect(() => {
    if (wasHidden.current && !hidden) void fly(false);
    wasHidden.current = hidden;
    // When the window is shown again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hidden]);
  const [trail, setTrail] = useState({ at: 0, hrefs: [start], reads: 0 });
  const [shown, setShown] = useState<Shown | undefined>(undefined);
  const [loading, startLoading] = useTransition();
  const [spot, setSpot] = useState<Spot>(kept.spot ?? { x: 96 + (place % 5) * 32, y: 24 + (place % 5) * 28 });
  // Chats, the main app, opens filling the desktop; every other app opens as a window.
  const [snap, setSnap] = useState<Snap>(kept.snap ?? (appOf(start) === "chats" ? "max" : "free"));
  const [aim, setAim] = useState<Snap>("free");
  /** Its free size once its corner has been dragged; until then its classes size it. */
  const [size, setSize] = useState<Size | null>(kept.size ?? null);
  const href = trail.hrefs[trail.at]!;
  const title = shown && shown !== "error" ? shown.title : "";
  const app = appFor(href);
  const Icon = app.Icon;

  useEffect(() => {
    startLoading(async () => {
      try {
        setShown(await show(href));
      } catch {
        setShown("error");
      }
    });
  }, [href, trail.reads]);

  useEffect(() => {
    if (title) onTitle(title);
  }, [title, onTitle]);

  useEffect(() => {
    onPlace(href);
  }, [href, onPlace]);

  useEffect(() => {
    onSnap(snap);
  }, [snap, onSnap]);

  const router = useMemo<AppRouterInstance>(() => {
    const go = (to: string, replace = false) => {
      const next = new URL(to, new URL(href, window.location.origin));
      const target = `${next.pathname}${next.search}`;
      const route = routeOf(next);
      if (route.kind === "leave") return;
      if (route.kind === "chat") return onLeave(route, false, windowKey);
      setTrail((t) =>
        replace
          ? { ...t, hrefs: t.hrefs.map((h, i) => (i === t.at ? target : h)) }
          : { at: t.at + 1, hrefs: [...t.hrefs.slice(0, t.at + 1), target], reads: t.reads },
      );
    };
    return {
      push: (to) => go(to),
      replace: (to) => go(to, true),
      back: () => setTrail((t) => ({ ...t, at: Math.max(0, t.at - 1) })),
      forward: () => setTrail((t) => ({ ...t, at: Math.min(t.hrefs.length - 1, t.at + 1) })),
      refresh: () => setTrail((t) => ({ ...t, reads: t.reads + 1 })),
      prefetch: () => {},
      bfcacheId: href,
    };
  }, [href, onLeave, windowKey]);

  useEffect(() => {
    if (!body.current) return;
    return catchLinks(body.current, (route, fresh) => (!fresh && owns(href, route) ? router.push(route.href) : onLeave(route, fresh, windowKey)));
  }, [router, onLeave, href, windowKey]);

  // The desktop sends a window it raises to the address a link named.
  const sent = useRef(goTo?.n ?? 0);
  useEffect(() => {
    if (!goTo || goTo.n === sent.current) return;
    sent.current = goTo.n;
    router.push(goTo.href);
  }, [goTo, router]);

  // Alt ← → and Alt ↑, while this window has the focus and no field does.
  useEffect(() => {
    if (!focused) return;
    const onKey = (event: KeyboardEvent) => {
      if (!event.altKey || (event.target as Element).closest?.("input, textarea, [contenteditable]")) return;
      if (event.key === "ArrowLeft") router.back();
      else if (event.key === "ArrowRight") router.forward();
      else if (event.key === "ArrowUp") router.push(app.href);
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focused, router, app.href]);

  /** Where the window is, as steps: the app, then the page (a service, a record) when it is deeper. */
  const opened = new URL(href, "http://desktop").searchParams.get("open");
  const deeper = new URL(href, "http://desktop").pathname !== new URL(app.href, "http://desktop").pathname;
  const steps = [{ label: app.label, to: app.href }, ...(opened ? [{ label: opened, to: href }] : deeper && title && title !== app.label ? [{ label: title, to: href }] : [])];

  const url = new URL(href, "http://desktop");

  /** The snap a drag ending at this point would take, by the desktop's edges. */
  const snapAt = (x: number, y: number): Snap => {
    const desk = box.current?.parentElement?.getBoundingClientRect();
    if (!desk) return "free";
    if (y <= desk.top + EDGE) return "max";
    if (x <= desk.left + EDGE) return "left";
    if (x >= desk.right - EDGE) return "right";
    return "free";
  };

  const drag = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (event.target as Element).closest("button, a")) return;
    // On a phone every window fills the screen; there is nowhere to drag it.
    if (window.matchMedia("(width < 48rem)").matches) return;
    const bar = event.currentTarget;
    const width = box.current?.offsetWidth ?? 0;
    // A snapped window lifts off under the pointer at its free size.
    const from =
      snap === "free"
        ? { x: event.clientX - spot.x, y: event.clientY - spot.y }
        : { x: Math.min(event.clientX, width / 2), y: event.clientY - (box.current?.offsetTop ?? 0) };
    const spotAt = (e: globalThis.PointerEvent): Spot => ({ x: Math.max(0, e.clientX - from.x), y: Math.max(0, e.clientY - from.y) });
    let moved = false;
    bar.setPointerCapture(event.pointerId);
    const move = (e: globalThis.PointerEvent) => {
      if (!moved) {
        moved = true;
        setSnap("free");
      }
      setSpot(spotAt(e));
      setAim(snapAt(e.clientX, e.clientY));
    };
    const up = (e: globalThis.PointerEvent) => {
      bar.removeEventListener("pointermove", move);
      setAim("free");
      if (!moved) return;
      setSnap(snapAt(e.clientX, e.clientY));
      onSpot(spotAt(e));
    };
    bar.addEventListener("pointermove", move);
    bar.addEventListener("pointerup", up, { once: true });
  };

  // The corner grows and shrinks a free window; its classes keep the floor.
  const resize = (event: PointerEvent<HTMLSpanElement>) => {
    if (event.button !== 0 || !box.current) return;
    event.preventDefault();
    const corner = event.currentTarget;
    const from = { x: event.clientX - box.current.offsetWidth, y: event.clientY - box.current.offsetHeight };
    corner.setPointerCapture(event.pointerId);
    const sizeAt = (e: globalThis.PointerEvent): Size => ({ width: e.clientX - from.x, height: e.clientY - from.y });
    const move = (e: globalThis.PointerEvent) => setSize(sizeAt(e));
    const up = (e: globalThis.PointerEvent) => {
      corner.removeEventListener("pointermove", move);
      onSize(sizeAt(e));
    };
    corner.addEventListener("pointermove", move);
    corner.addEventListener("pointerup", up, { once: true });
  };

  // Where a page in this window opens an address from code: here when it is this window's own,
  // as its links do; another app's opens in that app's window, and a fresh one when asked.
  const openHere = (to: string, fresh: boolean) => {
    const route = routeOf(new URL(to, window.location.origin));
    if (route.kind === "leave") return void window.open(to, "_blank", "noopener");
    if (!fresh && owns(href, route)) return router.push(route.href);
    onLeave(route, fresh, windowKey);
  };

  const places = placesOf(tiles).filter((place) => place !== snap);
  const barMenu: MenuItem[] = [
    { label: "Reload", primary: true, onSelect: router.refresh },
    ...(trail.at > 0 ? [{ label: "Back", onSelect: router.back }] : []),
    ...(trail.at < trail.hrefs.length - 1 ? [{ label: "Forward", onSelect: router.forward }] : []),
    "rule",
    ...places.map((place) => ({ label: SNAP_NAMES[place], onSelect: () => setSnap(place) })),
    "rule",
    copyItem("Copy address", linkTo(href)),
    { label: "Open as full page", onSelect: () => void window.open(href, "_blank", "noopener") },
    "rule",
    { label: "Minimise", onSelect: hide },
    { label: "Close", danger: true, onSelect: close },
  ];

  return (
    <>
      {/* Where the window will land when the drag lets go at an edge. */}
      {aim !== "free" ? (
        <span aria-hidden style={{ zIndex: z }} className={cn("absolute grid place-items-center border border-foreground/20 bg-wash", SNAPPED[aim])}>
          <span className="rounded-full bg-popover px-3 py-1 text-ui text-foreground shadow-raised">{SNAP_NAMES[aim]}</span>
        </span>
      ) : null}
      <section
        ref={box}
        data-os-window
        data-window-app={tileKey}
        data-window-key={windowKey}
        data-docked={docked ? "" : undefined}
        data-window-taken={taken ? "" : undefined}
        data-focused={focused ? "" : undefined}
        aria-label={title || "Window"}
        hidden={hidden}
        onPointerDownCapture={(e) => {
          // The agent's own clicks are the page's (atty/land.ts) and never trusted; a person's are. Its window stays where it stands.
          if (!e.isTrusted) return;
          onFocus();
          // Its own buttons, Stop and Give back, are no press in the window.
          if (docked && !(e.target as Element).closest("[data-agent-buttons]")) onTake?.();
        }}
        style={docked ? { zIndex: z, ...DOCKED } : tile ? { zIndex: z, ...tile } : snap === "free" ? { zIndex: z, left: spot.x, top: spot.y, ...size } : { zIndex: z }}
        className={cn(
          "absolute flex flex-col overflow-hidden rounded-[14px] border bg-card shadow-raised",
          "transition-[opacity,scale,translate] duration-300 ease-(--motion-ease) motion-reduce:transition-none",
          focused ? "border-foreground/15" : "border-border",
          docked ? cn("rounded-lg outline-2", taken || agent === "done" ? "outline-transparent" : agent === "waiting" ? "outline-accent" : "outline-(--agent)") : tile ? "" : snap === "free" ? "h-[min(640px,85%)] w-[min(880px,75%)] min-h-48 min-w-80" : SNAPPED[snap],
          "max-md:inset-0! max-md:h-full! max-md:w-full! max-md:rounded-none max-md:border-0",
        )}
      >
        <Menu items={barMenu} label="Window">
        <div
          data-os-titlebar
          onPointerDown={docked || tiles ? undefined : drag}
          onDoubleClick={(event) => !(event.target as Element).closest("button, a") && setSnap(snap === "max" ? "free" : "max")}
          className={cn(
            "grid h-10 shrink-0 cursor-grab grid-cols-[1fr_auto_1fr] items-center gap-2 px-2 shadow-bar select-none active:cursor-grabbing",
            focused ? "bg-popover" : "bg-card",
          )}
        >
          <span className="flex items-center gap-1">
            <Button variant="ghost" size="icon-xs" aria-label="Back" disabled={trail.at === 0} onClick={router.back}>
              <Icons.ArrowLeft />
            </Button>
            <Button variant="ghost" size="icon-xs" aria-label="Forward" disabled={trail.at === trail.hrefs.length - 1} onClick={router.forward}>
              <Icons.ArrowRight />
            </Button>
            {loading ? <Working className="ml-1" /> : null}
          </span>
          <nav aria-label="Path" className={cn("flex min-w-0 items-center gap-1 text-ui", focused ? "text-foreground" : "text-muted-foreground")}>
            {/* The app's icon: under Halo, in the app's own colour, as in the dock (os.css). */}
            <span data-app-icon data-app={appKeyOf(href)} aria-hidden className="mr-1 grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground [&_svg]:size-3.5">
              <Icon />
            </span>
            {steps.map((step, i) => (
              <span key={i} className="flex min-w-0 items-center gap-1">
                {i ? <Icons.ChevronRight className="size-3.5 shrink-0 text-faint" aria-hidden /> : null}
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => step.to !== href && router.push(step.to)}
                  aria-current={i === steps.length - 1 ? "page" : undefined}
                  className={cn("min-w-0 truncate rounded-md px-2", i === steps.length - 1 ? "font-semibold" : "text-muted-foreground")}
                >
                  <span className="truncate">{step.label}</span>
                </Button>
              </span>
            ))}
          </nav>
          <span className="flex items-center justify-end gap-1">
            {/* On a window the agent opened: what its chat does, and the one button for it. */}
            {docked && (taken || agent !== "done") ? (
              <span data-agent-buttons className="mr-1 flex items-center gap-2 text-ui whitespace-nowrap" aria-live="polite">
                {taken ? null : <Icons.Rings aria-hidden className={cn("size-4", agent === "waiting" ? "text-accent" : "agent-breathe text-(--agent)")} />}
                <span className={cn("max-md:hidden", agent === "waiting" && !taken ? "text-accent" : "text-muted-foreground", agent === "working" && !taken && "sr-only")}>
                  {taken ? "You have it" : agent === "waiting" ? "Waiting for you" : "Vasishta is working"}
                </span>
                {taken ? (
                  <Button size="xs" onClick={onGive}>
                    Give back
                  </Button>
                ) : (
                  <Button variant="outline" size="icon-xs" aria-label="Stop" title="Stop" onClick={onStop} className="tap">
                    <Icons.Stop />
                  </Button>
                )}
              </span>
            ) : null}
            {/* The agent's mark, on a window of the user's while it is lit in it (atty/listen.ts). */}
            {docked ? null : (
              <span role="img" aria-label="Vasishta is using this" title="Vasishta is using this" className="mr-1 hidden size-6 shrink-0 place-items-center text-(--agent) [[data-agent-lit]_&]:grid">
                <Icons.Rings aria-hidden className="size-4" />
              </span>
            )}
            <Button variant="ghost" size="icon-sm" aria-label="Minimise" onClick={hide} className="text-muted-foreground max-md:hidden">
              <Minimise />
            </Button>
            {docked ? null : <SnapLayouts snap={snap} tiles={tiles} onSnap={setSnap} />}
            <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={close} className="text-muted-foreground hover:bg-danger/15 hover:text-foreground">
              <Icons.Close />
            </Button>
          </span>
        </div>
        </Menu>
        <div ref={body} data-os-window-body className="flex min-h-0 flex-1 flex-col bg-background">
          <DesktopOpen.Provider value={openHere}>
          <WindowName.Provider value={onName}>
          <WindowShows.Provider value={onShows}>
          <AppRouterContext.Provider value={router}>
            <PathnameContext.Provider value={url.pathname}>
              <SearchParamsContext.Provider value={url.searchParams}>
                <NavigationPromisesContext.Provider value={null}>
                  <WindowFrame frame={frameFor(start, href)}>
                  {shown === "error" ? (
                    <ErrorState
                      title="Couldn’t open this page"
                      message="Vasishta isn’t reachable right now."
                      hint=""
                      action={
                        <Button variant="outline" size="sm" onClick={router.refresh}>
                          Try again
                        </Button>
                      }
                    />
                  ) : shown === null ? (
                    <EmptyState
                      title="This page doesn’t open in a window"
                      action={
                        <Button variant="outline" asChild>
                          <a href={href} target="_blank" rel="noreferrer">
                            Open in a new tab
                          </a>
                        </Button>
                      }
                    />
                  ) : (
                    shown === undefined ? (
                      // While the page loads: rows shaped like a list, fading in after a beat so a fast load never shows them.
                      <div className="p-6 max-md:p-4" aria-busy>
                        <SkeletonBody shape="list" />
                      </div>
                    ) : "app" in shown ? (
                      <DesktopApp app={shown.app} />
                    ) : (
                      shown.page
                    )
                  )}
                  </WindowFrame>
                </NavigationPromisesContext.Provider>
              </SearchParamsContext.Provider>
            </PathnameContext.Provider>
          </AppRouterContext.Provider>
          </WindowShows.Provider>
          </WindowName.Provider>
          </DesktopOpen.Provider>
        </div>
        {/* Where the click that waits would land. */}
        {asked ? <span aria-hidden className="pointer-events-none absolute z-20 size-12 -translate-1/2 rounded-full ring-4 ring-accent" style={{ left: asked.x, top: asked.y }} /> : null}
        {snap === "free" && !tile ? (
          <span aria-hidden data-os-resize onPointerDown={resize} className="absolute right-0 bottom-0 z-10 size-4 touch-none max-md:hidden" />
        ) : null}
      </section>
    </>
  );
}
