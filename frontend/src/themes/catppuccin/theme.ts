import { Figtree } from "next/font/google";
import type { Look } from "..";

const face = Figtree({ subsets: ["latin"], variable: "--os-figtree", display: "swap", preload: false });

export const catppuccin: Look = { label: "Catppuccin", bar: "top", font: face.variable, tiles: true };
