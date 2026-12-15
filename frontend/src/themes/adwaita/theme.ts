import { Inter } from "next/font/google";
import type { Look } from "..";

const face = Inter({ subsets: ["latin"], variable: "--os-inter", display: "swap", preload: false });

export const adwaita: Look = { label: "Adwaita", bar: "dash", font: face.variable };
