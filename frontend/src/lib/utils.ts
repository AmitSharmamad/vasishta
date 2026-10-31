import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// tailwind-merge only knows Tailwind's own size names; ours (globals.css
// @theme: ui, read, prose, display, the nav's three) would otherwise read as text colours, and
// a later `text-foreground` in the same cn() would silently drop the size.
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [{ text: ["ui", "read", "prose", "display", "nav", "nav-small", "nav-title"] }],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
