"use client";

// The packages installed, desktop-wide: every app row a .agent package made
// (GET /apps, origin "package"), read once when something first asks and read
// again whenever the installer, an install or an uninstall says one changed
// (the "vasishta-apps" event). The app grid and the spotlight list them; the
// waiting dialog and the install window tell a package from a service by them.
import { useSyncExternalStore } from "react";
import type { AppRow } from "@/lib/agent";

/** The event that says the packages changed: dispatch it after an install or an uninstall. */
export const PACKAGES_CHANGED = "vasishta-apps";

const EMPTY: AppRow[] = [];
let rows: AppRow[] = EMPTY;
/** Every app the server has, the desktop's own and its defaults too. */
let apps: AppRow[] = EMPTY;
let loaded = false;
const listeners = new Set<() => void>();

function load() {
  fetch("/api/agent/apps")
    .then((res) => (res.ok ? res.json() : []))
    .then((all: AppRow[]) => {
      apps = all;
      rows = all.filter((row) => row.origin === "package");
      listeners.forEach((fn) => fn());
    })
    .catch(() => {});
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  if (!loaded) {
    loaded = true;
    window.addEventListener(PACKAGES_CHANGED, load);
    load();
  }
  return () => {
    listeners.delete(fn);
  };
}

/** Every package installed, by its app row; empty until the first read lands. */
export function usePackages(): AppRow[] {
  return useSyncExternalStore(subscribe, () => rows, () => EMPTY);
}

/** Every app by its row; empty until the first read lands. */
export function useApps(): AppRow[] {
  return useSyncExternalStore(subscribe, () => apps, () => EMPTY);
}

/** Say the packages changed, so every reader reads them again. */
export function packagesChanged(): void {
  window.dispatchEvent(new Event(PACKAGES_CHANGED));
}
