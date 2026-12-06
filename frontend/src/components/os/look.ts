"use client";

// The desktop's own look, while a desktop is on the page: the faces a theme
// can pick (Ubuntu Sans by default, Ubuntu Sans Mono for code, EB Garamond for
// Parchment's answers, Vasishta Sans and Mono drawn for us in fonts/) and a
// pointer and hand drawn for it (os.css). The faces'
// variables go on the body, not the desktop, so menus and dialogs portalled to
// the body wear them too; they come off when the desktop leaves, and every
// other page keeps the system's faces. The settings page shows each face in
// itself through FACES.
import { EB_Garamond, Instrument_Sans, JetBrains_Mono, Kalam, Manrope, Newsreader, Onest, Press_Start_2P, Ubuntu_Sans, Ubuntu_Sans_Mono } from "next/font/google";
import localFont from "next/font/local";
import { useEffect } from "react";
import type { Theme } from "@/lib/prefs";
import "./os.css";
import "./vasishta.css";

const ubuntu = Ubuntu_Sans({ subsets: ["latin"], variable: "--os-sans", display: "swap" });
const mono = Ubuntu_Sans_Mono({ subsets: ["latin"], variable: "--os-mono", display: "swap" });
const instrument = Instrument_Sans({ subsets: ["latin"], variable: "--os-instrument", display: "swap" });
const manrope = Manrope({ subsets: ["latin"], variable: "--os-manrope", display: "swap" });
const onest = Onest({ subsets: ["latin"], variable: "--os-onest", display: "swap" });
const garamond = EB_Garamond({ subsets: ["latin"], variable: "--os-garamond", display: "swap" });
const newsreader = Newsreader({ subsets: ["latin"], variable: "--os-newsreader", display: "swap" });
// Retro's arcade face, for short labels only (the brand, window titles, tooltips): never body text.
const pixel = Press_Start_2P({ subsets: ["latin"], weight: "400", variable: "--os-pixel", display: "swap" });
/** The pixel face as a variable, for a page that draws Retro without a desktop on it (the Appearance preview). */
export const PIXEL_VARIABLE = pixel.variable;
// Notebook's hand: the whole interface written in pen (code keeps its mono).
const hand = Kalam({ subsets: ["latin"], weight: ["300", "400", "700"], variable: "--os-hand", display: "swap" });
/** The hand as a variable, for the Appearance preview of Notebook. */
export const HAND_VARIABLE = hand.variable;
// Arch's face, and Vasishta's: the whole interface in JetBrains Mono, as an Arch terminal sets it.
const arch = JetBrains_Mono({ subsets: ["latin"], variable: "--os-arch", display: "swap" });
/** The Arch face as a variable, for the Appearance previews of Arch and Vasishta. */
export const ARCH_VARIABLE = arch.variable;
const vasishta = localFont({
  src: [
    { path: "./fonts/VasishtaText.woff2", weight: "400" },
    { path: "./fonts/VasishtaBold.woff2", weight: "700" },
  ],
  variable: "--os-vasishta",
  display: "swap",
});
const vasishtaMono = localFont({ src: "./fonts/VasishtaMono.woff2", variable: "--os-vasishta-mono", display: "swap" });

/** Each interface face a theme can pick, by its name in Theme, with its kind and the class
 *  that sets a sample in it; the system's own has no font to load, so its class names the stack. */
export const FACES: Record<Theme["face"], { label: string; kind: "sans" | "serif"; className: string }> = {
  ubuntu: { label: "Ubuntu", kind: "sans", className: ubuntu.className },
  vasishta: { label: "Vasishta", kind: "sans", className: vasishta.className },
  instrument: { label: "Instrument", kind: "sans", className: instrument.className },
  manrope: { label: "Manrope", kind: "sans", className: manrope.className },
  onest: { label: "Onest", kind: "sans", className: onest.className },
  system: { label: "System", kind: "sans", className: "[font-family:-apple-system,BlinkMacSystemFont,'Segoe_UI',system-ui,sans-serif]" },
  newsreader: { label: "Newsreader", kind: "serif", className: newsreader.className },
  garamond: { label: "Garamond", kind: "serif", className: garamond.className },
};

const VARIABLES = [ubuntu, mono, vasishta, vasishtaMono, instrument, manrope, onest, garamond, newsreader, pixel, hand, arch].map((font) => font.variable);

/** Put the desktop's faces on the body while the calling desktop is mounted. */
export function useDesktopLook(): void {
  useEffect(() => {
    document.body.classList.add(...VARIABLES);
    return () => document.body.classList.remove(...VARIABLES);
  }, []);
}
