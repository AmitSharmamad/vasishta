import { Noto_Sans } from "next/font/google";
import { Icons } from "@/lib/icons";
import type { Look } from "..";

const face = Noto_Sans({ subsets: ["latin"], variable: "--os-noto", display: "swap", preload: false });

export const breeze: Look = {
  label: "Breeze",
  bar: "foot",
  font: face.variable,
  controls: { Minimise: Icons.ChevronDown, Maximise: Icons.ChevronUp, Restore: Icons.Unfold },
};
