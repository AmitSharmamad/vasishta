"use client";

// Settings › Appearance on the whole app: the palette, light or dark, and whether
// anything moves, as attributes on <html> (data-theme, data-mode, data-motion) that globals.css
// reads. <Appearance/> keeps them in step with the choice and, on "system",
// with the system as it changes, and leaves them in two cookies the root
// layout reads, so the next page arrives in the right mode with no flash.
import { useEffect } from "react";
import { MODE_COOKIE, MOTION_COOKIE, THEME_COOKIE } from "./appearance-keys";
import { usePrefs, type Theme } from "./prefs";

const DARK = "(prefers-color-scheme: dark)";

const YEAR = 60 * 60 * 24 * 365;

function modeOf(mode: Theme["mode"]): "dark" | "light" {
  if (mode === "system") return window.matchMedia(DARK).matches ? "dark" : "light";
  return mode;
}

/** Whether motion is off, by the system or by the setting. For motion drawn in script. */
export function stillness(): boolean {
  return document.documentElement.dataset.motion === "reduce" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function Appearance() {
  const { theme } = usePrefs();
  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      // Jarvis is a display after dark: it keeps the dark mode whatever the setting.
      const mode = theme.palette === "jarvis" ? "dark" : modeOf(theme.mode);
      root.dataset.mode = mode;
      if (theme.palette === "jarvis") root.dataset.theme = "jarvis";
      else delete root.dataset.theme;
      if (theme.motion === "reduce") root.dataset.motion = "reduce";
      else delete root.dataset.motion;
      document.cookie = `${MODE_COOKIE}=${mode}; path=/; max-age=${YEAR}; samesite=lax`;
      document.cookie = `${MOTION_COOKIE}=${theme.motion}; path=/; max-age=${YEAR}; samesite=lax`;
      document.cookie = `${THEME_COOKIE}=${theme.palette}; path=/; max-age=${YEAR}; samesite=lax`;
    };
    apply();
    if (theme.mode !== "system") return;
    const query = window.matchMedia(DARK);
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, [theme.palette, theme.mode, theme.motion]);
  return null;
}
