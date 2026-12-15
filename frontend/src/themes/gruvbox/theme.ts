import { IBM_Plex_Sans } from "next/font/google";
import type { Look } from "..";

const face = IBM_Plex_Sans({ subsets: ["latin"], variable: "--os-plex", display: "swap", preload: false });

export const gruvbox: Look = { label: "Gruvbox", bar: "dash", font: face.variable };
