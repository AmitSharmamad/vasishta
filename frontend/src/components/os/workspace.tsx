"use client";

// The desktop's workspaces, as an Arch desktop has them: each with windows of its own, one in
// view at a time, named by a number at the bar's left end. 1 is the user's, with the chat on its
// ground; the agent opens its windows in the next number with none (desktop.tsx). One behind is
// not taken off the page: it stays laid out at its full size, unseen under the one in view, so
// the agent works its windows as it would in front (atty/act.ts).
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Layer } from "@/lib/layer";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/** A workspace not in view: under everything, where no press of the user's reaches it. */
export const BEHIND = "-z-10 opacity-0";

/** Over every window of its workspace, however often they were raised: the most a z-index holds. */
const TOP = 2_147_483_647;

/** One workspace's windows, and over them what they open: their menus and dialogs. */
export function Space({ n, behind, style, children }: { n: number; behind: boolean; style?: CSSProperties; children: ReactNode }) {
  const [over, setOver] = useState<HTMLElement | null>(null);
  return (
    <div
      data-os-workspace={n}
      data-os-behind={behind ? "" : undefined}
      aria-hidden={behind}
      className={cn(
        "pointer-events-none absolute inset-0 isolate transition-[right] duration-300 ease-(--motion-ease) motion-reduce:transition-none max-md:bottom-15 [&>*]:pointer-events-auto",
        behind ? BEHIND : "z-10",
      )}
      style={style}
    >
      <Layer.Provider value={over}>{children}</Layer.Provider>
      <div ref={setOver} className="absolute" style={{ zIndex: TOP }} />
    </div>
  );
}

/** The numbers: the one in view filled, one the agent works in underlined in its blue, one where it waits on the user in saffron. */
export function Numbers({ all, at, working, waiting, onGo }: { all: number[]; at: number; working: Set<number>; waiting: Set<number>; onGo: (n: number) => void }) {
  return (
    <nav aria-label="Workspaces" className="flex shrink-0 items-center gap-1">
      {all.map((n) => {
        const asks = waiting.has(n);
        const said = `Workspace ${n}${asks ? ", waiting for you" : working.has(n) ? ", Vasishta is working" : ""}`;
        return (
          <Tooltip key={n}>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={said}
                aria-current={n === at ? "true" : undefined}
                // The press leaves the focus where it was, so it is there again when the user comes back.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onGo(n)}
                className={cn(
                  "relative font-semibold",
                  n === at ? "bg-wash text-foreground" : "text-muted-foreground",
                  asks && "bg-accent text-accent-foreground hover:bg-accent/90 hover:text-accent-foreground",
                )}
              >
                {n}
                {working.has(n) && !asks ? <span aria-hidden className="agent-breathe absolute inset-x-2 bottom-0 h-1 rounded-full bg-(--agent)" /> : null}
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">{said}</TooltipContent>
          </Tooltip>
        );
      })}
    </nav>
  );
}

/** A menu or a dialog, open. */
const OPEN = ":is([role=dialog],[role=alertdialog],[role=menu],[role=listbox])[data-state=open]";
/** What an open one listens for on the page, to hold the focus, to close at a press outside it and to keep the page from scrolling. */
const HELD = ["focusin", "focusout", "pointerdown", "wheel", "touchmove"];
const behind = (at: EventTarget | null) => at instanceof Element && at.closest("[data-os-behind]") !== null;

/** What is open in a workspace behind holds nothing in the one in view: neither the user's focus, nor a press, nor a
 *  scroll reaches it, and Tab does not walk into it. */
export function useBehind(): void {
  useEffect(() => {
    const gone = new AbortController();
    // On the document before any of them opens, so this is heard before theirs.
    const hold = (event: Event) => {
      const open = [...document.querySelectorAll(OPEN)];
      if (!behind(event.target) && open.length && open.every(behind)) event.stopImmediatePropagation();
    };
    for (const name of HELD) document.addEventListener(name, hold, { signal: gone.signal });
    const tab = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || !event.isTrusted) return;
      const all = [...document.querySelectorAll<HTMLElement>("[data-os-behind]")];
      for (const one of all) one.inert = true;
      // Only while the browser moves the focus: the agent could not work them inert.
      setTimeout(() => all.forEach((one) => (one.inert = false)));
    };
    window.addEventListener("keydown", tab, { capture: true, signal: gone.signal });
    return () => gone.abort();
  }, []);
}
