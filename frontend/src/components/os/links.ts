// Where an address goes on the desktop (/os). The chat is the ground: a chat's
// address swaps the chat on the desktop, every other page of the app opens in
// a window over it, and the doors (sign-in, first run) and anything off this
// origin are left to the browser. The existing components keep their
// links as they are; the desktop and each window catch the click before Next
// acts on it.

import { serviceHref } from "@/lib/gate";

/** What a click on an address does on the desktop. */
export type Route =
  | { kind: "chat"; chat: string | null; hash: string; draft?: string; send?: boolean }
  | { kind: "window"; href: string }
  | { kind: "leave" };

const LEFT = ["/login", "/setup", "/os"];

const under = (path: string, base: string) => path === base || path.startsWith(`${base}/`);

export function routeOf(url: URL): Route {
  if (url.origin !== window.location.origin) return { kind: "leave" };
  const path = url.pathname;
  // The desktop's own address for a chat opens it in the Chats app, as /chat/<id> does.
  if (path === "/os" && url.searchParams.get("chat")) return { kind: "chat", chat: url.searchParams.get("chat"), hash: url.hash };
  if (path === "/os" && url.searchParams.get("draft")) return { kind: "chat", chat: null, hash: "", draft: url.searchParams.get("draft") ?? undefined };
  if (LEFT.some((base) => under(path, base))) return { kind: "leave" };
  if (path === "/chat/new" || path === "/chat") return { kind: "chat", chat: null, hash: "", draft: url.searchParams.get("draft") ?? undefined, send: url.searchParams.get("send") === "1" };
  if (path.startsWith("/chat/") && !path.endsWith("/review")) {
    return { kind: "chat", chat: decodeURIComponent(path.slice("/chat/".length)), hash: url.hash };
  }
  // A service's old page, where a package's Sign in still sends it: its panel in Applications.
  if (path.startsWith("/services/")) return { kind: "window", href: serviceHref(decodeURIComponent(path.slice("/services/".length))) };
  return { kind: "window", href: `${path}${url.search}` };
}

/** The desktop's own address for a chat, or a fresh one (its box filled with `draft`). */
export function chatHref(chat: string | null, hash = "", draft = ""): string {
  if (chat) return `/os?chat=${encodeURIComponent(chat)}${hash}`;
  return draft ? `/os?draft=${encodeURIComponent(draft)}` : "/os";
}

/** Which app an address belongs to: its first part, so one app is one window. */
export function appOf(href: string): string {
  const parts = new URL(href, "http://localhost").pathname.split("/").filter(Boolean);
  // The settings pages live under /admin, one app each; so do the installed packages under /apps.
  const two = parts[0] === "admin" || parts[0] === "apps";
  return (two ? parts.slice(0, 2) : parts.slice(0, 1)).join("/");
}

/** Catch a click on an app link inside `root` before Next follows it, and
 *  hand its route to `go`: a plain click follows it where it is, a Ctrl or ⌘
 *  click or a middle click asks for a fresh window, as a file manager opens a
 *  folder in a new window. Shift and Alt clicks, a new tab, a download and a
 *  door pass to the browser; so does a link inside a window, when the desktop
 *  is the root. */
export function catchLinks(
  root: Window | HTMLElement,
  go: (route: Exclude<Route, { kind: "leave" }>, fresh: boolean) => void,
): () => void {
  const onClick = (event: Event) => {
    if (!(event instanceof MouseEvent)) return;
    if (event.button > 1 || event.shiftKey || event.altKey) return;
    const fresh = event.button === 1 || event.metaKey || event.ctrlKey;
    const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (!(link instanceof HTMLAnchorElement) || link.target === "_blank" || link.hasAttribute("download")) return;
    if (root instanceof Window && link.closest("[data-os-window]")) return;
    const route = routeOf(new URL(link.href));
    if (route.kind === "leave") return;
    event.preventDefault();
    event.stopPropagation();
    go(route, fresh);
  };
  root.addEventListener("click", onClick, true);
  root.addEventListener("auxclick", onClick, true);
  return () => {
    root.removeEventListener("click", onClick, true);
    root.removeEventListener("auxclick", onClick, true);
  };
}
