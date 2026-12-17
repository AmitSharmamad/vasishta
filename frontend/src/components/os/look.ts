"use client";

// The desktop's own look, while a desktop is on the page: its faces (Ubuntu
// Sans and Ubuntu Sans Mono under everything, JetBrains Mono for every word
// under Vasishta and Nord and for code in every theme, and each theme's own
// face, src/themes) and the pointers drawn for it (cursors.ts, os.css).
// The faces' variables go on the body, not the desktop, so menus and dialogs
// portalled to the body wear them too; they come off when the desktop leaves,
// and every other page keeps the system's faces.
import { JetBrains_Mono, Ubuntu_Sans, Ubuntu_Sans_Mono } from "next/font/google";
import { useEffect } from "react";
import { usePrefs } from "@/lib/prefs";
import { LOOK_NAMES, lookOf } from "@/themes";
import { pointerVariables } from "./cursors";
import "./os.css";
import "@/themes/index.css";
import "@/app/phone.css";

const ubuntu = Ubuntu_Sans({ subsets: ["latin"], variable: "--os-sans", display: "swap" });
const mono = Ubuntu_Sans_Mono({ subsets: ["latin"], variable: "--os-mono", display: "swap" });
// Vasishta's face: the whole interface in JetBrains Mono, as an Arch terminal sets it.
const arch = JetBrains_Mono({ subsets: ["latin"], variable: "--os-arch", display: "swap" });
/** The face as a variable, for the Appearance preview. */
export const ARCH_VARIABLE = arch.variable;

const VARIABLES = [...[ubuntu, mono, arch].map((font) => font.variable), ...LOOK_NAMES.flatMap((name) => lookOf(name).font ?? [])];

/** Put the desktop's faces on the body while the calling desktop is mounted. */
export function useDesktopLook(): void {
  const { theme } = usePrefs();
  useEffect(() => {
    document.body.classList.add(...VARIABLES);
    return () => document.body.classList.remove(...VARIABLES);
  }, []);
  // The pointers at the size chosen, on the body so menus and dialogs portalled there wear them too.
  useEffect(() => {
    const pointers = pointerVariables(theme.pointer);
    pointers.forEach(([name, value]) => document.body.style.setProperty(name, value));
    return () => pointers.forEach(([name]) => document.body.style.removeProperty(name));
  }, [theme.pointer]);
}
