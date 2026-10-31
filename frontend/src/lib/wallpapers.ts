// The photographs a desktop can wear behind Slate and Glass (Settings ›
// Appearance › Background), beside the backgrounds os.css draws in the colour.
// Each is a 4K landscape from Unsplash (free to use, no credit asked), kept in
// public/wallpapers as <value>.jpg for the desktop and <value>-small.jpg for a
// swatch. An element wears one as data-os-photo with its --os-photo, and
// os.css lays it over the colour.
import type { CSSProperties } from "react";

export const PHOTOS = [
  { value: "peaks", label: "Peaks" },
  { value: "annapurna", label: "Annapurna" },
  { value: "starlight", label: "Starlight" },
  { value: "summit", label: "Summit" },
  { value: "yosemite", label: "Yosemite" },
  { value: "alpine", label: "Alpine lake" },
  { value: "braies", label: "Braies" },
  { value: "lake", label: "Still lake" },
  { value: "beach", label: "Beach" },
  { value: "sunset", label: "Sunset" },
  { value: "fog", label: "Fog" },
  { value: "skye", label: "Skye" },
  { value: "meadow", label: "Meadow" },
] as const;

export type Photo = (typeof PHOTOS)[number]["value"];

/** The attributes an element wears to show a wallpaper's photograph: the full
 *  picture on the desktop, the small one in a swatch; none for a drawn background. */
export function photoOf(
  wallpaper: string,
  size: "full" | "small",
): { "data-os-photo"?: ""; style?: CSSProperties } {
  if (!PHOTOS.some((photo) => photo.value === wallpaper)) return {};
  const file = size === "full" ? wallpaper : `${wallpaper}-small`;
  return {
    "data-os-photo": "",
    style: { "--os-photo": `url("/wallpapers/${file}.jpg")` } as CSSProperties,
  };
}
