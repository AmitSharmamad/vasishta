// Opening a fresh chat without reloading the page, so the app-wide viewer (and
// whatever it is playing) survives. The console shows the chat its address
// names and mounts afresh whenever the address changes under it
// (components/chat/console.tsx), so New only has to move the address.
//
// A chat opened at /chat/new takes its session id into the address bar when
// its first message is sent (`nameStartedChat`), in place: the page underneath
// is still the /chat/new door. So while the bar shows that id, New adds
// /chat/new as a history entry (Back returns to the conversation). Already on
// /chat/new the address cannot move, so New counts a fresh chat instead and
// the console remounts on the count. Either way the route does not change, so
// the viewer is told directly that its chat was left. On the desktop (/os)
// the chat rides the query, so New always counts a fresh chat, its box filled
// with a draft when one is given.
import { useSyncExternalStore } from "react";
import type { useRouter } from "next/navigation";
import { leaveFor } from "./viewer";
import { chatHref } from "@/components/os/links";

/** The address a chat opened at /chat/new was renamed to, while it shows. */
let renamed: string | null = null;

/** How many fresh chats New asked for in place; the console is keyed by it. */
let fresh = 0;
const listeners = new Set<() => void>();

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** The count of fresh chats asked for in place. */
export function useFreshChats(): number {
  return useSyncExternalStore(subscribe, () => fresh, () => 0);
}

/** A new chat started: the address bar takes its session id, in place, through the console's `rename`. */
export function nameStartedChat(session: string, rename: (path: string) => void): void {
  const desktopNew = window.location.pathname === "/os" && !new URLSearchParams(window.location.search).get("chat");
  if (window.location.pathname !== "/chat/new" && !desktopNew) return;
  renamed = `/chat/${encodeURIComponent(session)}`;
  rename(renamed);
}

export function openNewChat(router: ReturnType<typeof useRouter>, draft = ""): void {
  const path = window.location.pathname;
  // On the desktop the path is /os either way: the query clears in place and the
  // console remounts once, on the count, with no trip to the server.
  if (path === "/os") {
    window.history.pushState(null, "", chatHref(null, "", draft));
    fresh += 1;
    listeners.forEach((fn) => fn());
    renamed = null;
    leaveFor("/chat/new");
    return;
  }
  if (path === "/chat/new" || path === renamed) {
    if (path === renamed) window.history.pushState(null, "", "/chat/new");
    else {
      fresh += 1;
      listeners.forEach((fn) => fn());
    }
    renamed = null;
    leaveFor("/chat/new");
    router.refresh();
  } else router.push("/chat/new");
}
