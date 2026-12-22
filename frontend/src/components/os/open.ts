"use client";

// Opening an address from code, as a click on its link would: on the desktop
// the desktop routes it (a chat swaps the ground, a page opens in its app's
// window, or in a fresh one when `fresh`); on a plain page Next follows it, and
// `fresh` is a new browser tab.
import { createContext, useContext } from "react";
import { useRouter } from "next/navigation";

export const DesktopOpen = createContext<((href: string, fresh: boolean) => void) | null>(null);

/** Puts a chat on the desktop itself, under the windows; null on a plain page, which has no desktop. */
export const DesktopChat = createContext<((chat: string) => void) | null>(null);

/** Where a window's page says what is open in it (the chat in front), for the window's button in the bar. */
export const WindowName = createContext<((name: string) => void) | null>(null);

/** Where a window's page says what it shows, as its pointer (chat# for the chat in front), for the
 *  windows the desktop reports to the agent (atty/windows.ts); null for nothing of its own. */
export const WindowShows = createContext<((pointer: string | null) => void) | null>(null);

/** True inside the desktop, where "Open in new window" means a desktop window. */
export const useOnDesktop = () => useContext(DesktopOpen) !== null;

export function useOpenHref() {
  const desk = useContext(DesktopOpen);
  const router = useRouter();
  return (href: string, fresh = false) => {
    if (desk) return desk(href, fresh);
    if (fresh) return void window.open(href, "_blank", "noopener");
    router.push(href);
  };
}

/** The address as a link to hand on: absolute, on this origin. Drawn on the
 *  server, where there is no origin, it stays as it is; the menu is only ever
 *  opened in the browser, after the client has drawn it again. */
export const linkTo = (href: string) => (typeof window === "undefined" ? href : new URL(href, window.location.origin).href);
