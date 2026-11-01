// Next's navigation, for an app running alone in its package's window: the
// app's own addresses (its home, as `/github?repo=…`) are kept here, in the
// page, so the desktop's app code moves between its views exactly as it does
// in a desktop window; any other address is handed to the window to open. The
// build puts this module where the app imports `next/navigation`.
import { useSyncExternalStore } from "react";
import { openOutside } from "./bridge";

let home = "/";
let trail: string[] = ["/"];
let at = 0;
let search = new URLSearchParams();
const listeners = new Set<() => void>();

/** Where the app lives: its first address, and the path its own addresses share. */
export function startAt(path: string): void {
  home = path;
  trail = [path];
  at = 0;
  search = new URLSearchParams();
}

function moved(): void {
  search = new URLSearchParams(new URL(trail[at]!, "http://app").search);
  listeners.forEach((fn) => fn());
}

function go(href: string, replace: boolean): void {
  const url = new URL(href, "http://app");
  if (url.origin !== "http://app" || url.pathname !== home) return openOutside(href);
  const next = `${url.pathname}${url.search}`;
  if (replace) trail[at] = next;
  else {
    trail = [...trail.slice(0, at + 1), next];
    at = trail.length - 1;
  }
  moved();
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

const router = {
  push: (href: string) => go(href, false),
  replace: (href: string) => go(href, true),
  back: () => {
    if (at > 0) {
      at -= 1;
      moved();
    }
  },
  forward: () => {
    if (at < trail.length - 1) {
      at += 1;
      moved();
    }
  },
  refresh: () => moved(),
  prefetch: () => {},
};

export function useRouter() {
  return router;
}

export function useSearchParams(): URLSearchParams {
  return useSyncExternalStore(subscribe, () => search, () => search);
}

export function usePathname(): string {
  return home;
}
