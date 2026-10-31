"use client";

// The frame that holds the rail and the leaf together, so the burger can move
// both at once: the sidebar's width and the content's left inset are one piece
// of state. Collapsed, the rail is an icon strip (the content slides left to
// meet it); expanded, it carries its labels. On a phone there is no strip: the
// rail is a drawer, off-canvas until the burger in the leaf's header opens it
// OVER the leaf behind a scrim, and a tap on a link or the scrim closes it
// again. The choice persists (localStorage) on a desk only; the first visit
// defaults to open on a desk, closed on a phone.
//
// The state lives in a tiny external store read through useSyncExternalStore, so
// the snapshot is pure (no setState-in-effect) and every leaf shares it.
//
// The file viewer rides here too, outside every leaf, so a playing file
// survives navigation. Open as a panel, it splits the row: the leaf gives up
// the panel's width on the right, so the chat sits beside the file, not under.
import { usePathname } from "next/navigation";
import { type CSSProperties, useEffect, useSyncExternalStore } from "react";
import { Icons } from "@/lib/icons";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { migrated } from "@/lib/storage";
import { usePanelWidth, useViewer } from "@/lib/viewer";
import { NowViewing } from "@/components/chat/now-viewing";
import { FloatingLayer } from "@/components/chat/render/floating-layer";
import { PrimaryNav } from "./primary-nav";
import { isSettingsPath, SettingsNav } from "./settings-nav";

const KEY = "vasishta:nav-open";
const DESKTOP = "(min-width: 768px)";

const listeners = new Set<() => void>();
let resolved: boolean | null = null; // null until the first client read

const desk = () => window.matchMedia(DESKTOP).matches;

function snapshot(): boolean {
  if (resolved !== null) return resolved;
  try {
    const saved = localStorage.getItem(migrated(KEY));
    resolved = saved === null ? desk() : saved === "1";
  } catch {
    resolved = true; // storage/matchMedia unavailable — default open
  }
  return resolved;
}

/** The desk default for server render; the client reconciles on hydration. */
function serverSnapshot(): boolean {
  return true;
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function setNavOpen(next: boolean): void {
  resolved = next;
  try {
    // Only a desk's choice is remembered: a phone's drawer is transient, and
    // closing it must never collapse the rail the next desk visit opens on.
    if (desk()) localStorage.setItem(KEY, next ? "1" : "0");
  } catch {
    /* storage disabled — the in-memory value still drives this session */
  }
  listeners.forEach((fn) => fn());
}

/** False in the server HTML and the hydrating render, true after — so the
 *  phone's drawer, which only the client can know is closed, is never painted
 *  open by the desk-default markup. */
const never = () => () => {};
function useHydrated(): boolean {
  return useSyncExternalStore(never, () => true, () => false);
}

/** The burger a leaf's header wears below md, where the rail has no strip of
 *  its own to carry one. Hidden on a desk. */
export function NavToggle({ className }: { className?: string }) {
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={() => setNavOpen(true)}
      aria-label="Open navigation"
      data-nav-toggle
      className={cn("-ml-2 text-muted-foreground md:hidden", className)}
    >
      <Icons.Menu className="size-5" />
    </Button>
  );
}

export function Shell({ children, signedIn }: { children: React.ReactNode; signedIn: boolean }) {
  const open = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const hydrated = useHydrated();
  const path = usePathname();
  // The door (sign-in, first run) and anything seen signed out stand outside
  // the rail: no user, no nav. The desktop (/os) brings its own dock and top
  // bar, so the rail isn't drawn under it, where it would still take the
  // keyboard's first stops.
  const door =
    !signedIn ||
    path === "/login" ||
    path === "/setup" ||
    path.startsWith("/setup/") ||
    path === "/os" ||
    path.startsWith("/os/");

  // On a phone the drawer overlays the leaf, so a tap-through to a new route
  // closes it — read the store's live value so opening the drawer (which doesn't
  // change the route) never re-closes it.
  useEffect(() => {
    if (snapshot() && !desk()) setNavOpen(false);
  }, [path]);

  // Below md the rail shows only as the open drawer, and only once hydrated.
  const drawer = open && hydrated;

  const viewer = useViewer();
  const panel = usePanelWidth();
  const split = viewer !== null && !viewer.mini;

  const framed = (
    <>
      <PrimaryNav
        open={open}
        onToggle={() => setNavOpen(!open)}
        className={cn("max-md:w-60", drawer ? "" : "max-md:-translate-x-full")}
      />
      {/* The phone scrim — only while the drawer rides over the leaf. Sized to
          the viewport; the same veil the dialogs draw. Above the leaf's sticky
          header, under the rail. */}
      {drawer ? (
        <Button
          variant="ghost"
          aria-label="Close navigation"
          onClick={() => setNavOpen(false)}
          className="fixed inset-0 z-[25] h-auto w-auto rounded-none bg-black/50 hover:bg-black/50 md:hidden"
        />
      ) : null}
      {/* min-h-dvh, not min-h-screen: on a phone 100vh is the *large* viewport
          (URL bar hidden), which overshoots the visible area and lets the page
          scroll — dragging the chat leaf's h-dvh composer below the fold. The
          dynamic viewport matches what the chat leaf measures, so the composer
          pins to the visible bottom; on a desk dvh == vh, so nothing moves. */}
      <div
        style={split ? ({ "--viewer-w": `${panel}px` } as CSSProperties) : undefined}
        className={cn(
          "flex min-h-dvh flex-col transition-[padding] duration-300 ease-(--motion-ease)",
          open ? "md:pl-60" : "md:pl-16",
          split && "md:pr-(--viewer-w)",
        )}
      >
        {/* A settings page gets the settings' own nav beside it. */}
        {isSettingsPath(path) ? (
          <div className="flex flex-1 flex-col md:flex-row">
            <SettingsNav />
            <div className="flex min-w-0 flex-1 flex-col">{children}</div>
          </div>
        ) : (
          children
        )}
      </div>
    </>
  );

  // The viewer sits at one place in the tree whichever branch renders, so
  // stepping through a door (the docs) never remounts it mid-play.
  return (
    <>
      {door ? children : framed}
      <NowViewing />
      <FloatingLayer />
    </>
  );
}
