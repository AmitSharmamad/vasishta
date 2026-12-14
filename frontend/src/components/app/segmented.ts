// The segmented control's look, one owner for every switch between named views (Grid and List,
// a deck of runs, Dark and Light, a call's views): a quiet track, the chosen segment raised on
// it. Each switch keeps its own element and roles (buttons, radios, tabs or links); only the
// look is shared.
import { cn } from "@/lib/utils";

/** The track the segments sit in. */
export const SEGMENTED = "inline-flex shrink-0 flex-wrap items-center gap-1 rounded-md bg-secondary p-0.5";

/** One segment, raised when it is the one chosen. */
export function segment(on: boolean): string {
  return cn(
    "inline-flex h-6 items-center gap-1 rounded-sm px-2 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring",
    on ? "bg-background text-foreground ring-1 ring-border hover:bg-background" : "text-muted-foreground hover:text-foreground",
  );
}
