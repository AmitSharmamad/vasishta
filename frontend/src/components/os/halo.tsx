"use client";

// Halo, the desktop's lit look (Settings › Appearance › Look): Glass's frosted
// surfaces over a ground lit by three soft lights in the theme colour, a key
// light, a warm counter light and a bridge between them, each theme with its
// own composition (where the lights sit). The lights drift slowly; a fourth,
// faint one follows the pointer. Everything is drawn by os.css from the
// attributes the desktop wears (data-halo-layout, data-halo-light,
// data-hue); this module holds the presets, and the lights' own elements.
import { useEffect, useRef } from "react";
import type { CSSProperties } from "react";
import { stillness } from "@/lib/appearance";
import type { Theme } from "@/lib/prefs";

export type HaloLayout = Theme["haloCustom"]["layout"];

/** Each preset colour's composition: Slack-like, a theme differs in where its light falls too. */
export const HALO_LAYOUT: Record<Exclude<Theme["hue"], "custom">, HaloLayout> = {
  graphite: "corners",
  ocean: "horizon",
  forest: "diagonal",
  plum: "centre",
  ember: "sunset",
};

/** The lights' positions, as a preview draws them (key, counter, bridge), and each layout's name. */
export const HALO_LAYOUTS: Record<HaloLayout, { label: string; at: [string, string, string] }> = {
  corners: { label: "Corners", at: ["10% 0%", "92% 100%", "50% 62%"] },
  horizon: { label: "Horizon", at: ["50% 108%", "88% 0%", "8% 40%"] },
  diagonal: { label: "Diagonal", at: ["96% 0%", "4% 100%", "50% 50%"] },
  centre: { label: "Centre", at: ["50% 36%", "4% 96%", "96% 92%"] },
  sunset: { label: "Sunset", at: ["16% 100%", "80% 104%", "82% 0%"] },
};

/** The layout a theme lights the desktop in. */
export const haloLayoutOf = (theme: Theme): HaloLayout => (theme.hue === "custom" ? theme.haloCustom.layout : HALO_LAYOUT[theme.hue]);

/** The custom theme's colours, as the variables the lights read; presets take theirs from os.css. */
export const haloStyle = (theme: Theme): CSSProperties =>
  theme.hue === "custom"
    ? ({ "--la": theme.haloCustom.a, "--lb": theme.haloCustom.b, "--lc": theme.haloCustom.c } as CSSProperties)
    : {};

/** The attributes the desktop (and a preview) wears for Halo. */
export function haloAttrs(theme: Theme) {
  return {
    "data-halo": "",
    "data-halo-layout": haloLayoutOf(theme),
    "data-halo-light": theme.haloLight,
    "data-halo-windows": theme.haloWindows === "on" ? "" : undefined,
    "data-halo-accents": theme.haloAccents === "on" ? "" : undefined,
  };
}

/** The lights themselves, behind everything on the desktop. Purely a picture. */
export function HaloLights() {
  const pointer = useRef<HTMLSpanElement>(null);
  // The pointer's light eases after the pointer, a few percent a frame; held still when motion is reduced.
  useEffect(() => {
    let x = innerWidth / 2;
    let y = innerHeight / 2;
    let tx = x;
    let ty = y;
    let frame = 0;
    const onMove = (event: PointerEvent) => {
      tx = event.clientX;
      ty = event.clientY;
    };
    const step = () => {
      if (!stillness()) {
        x += (tx - x) * 0.04;
        y += (ty - y) * 0.04;
        pointer.current?.style.setProperty("--px", `${x}px`);
        pointer.current?.style.setProperty("--py", `${y}px`);
      }
      frame = requestAnimationFrame(step);
    };
    addEventListener("pointermove", onMove);
    frame = requestAnimationFrame(step);
    return () => {
      removeEventListener("pointermove", onMove);
      cancelAnimationFrame(frame);
    };
  }, []);
  return (
    <div data-halo-lights aria-hidden>
      <span data-light="a" />
      <span data-light="c" />
      <span data-light="b" />
      <span data-light="p" ref={pointer} />
      <span data-light="vignette" />
      <span data-light="grain" />
    </div>
  );
}
