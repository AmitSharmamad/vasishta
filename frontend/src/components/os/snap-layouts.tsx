"use client";

// Snap layouts, as macOS and Windows 11 taught them: resting on a window's
// Maximise (or ↓ on it) shows the places the window can take, each drawn as
// what it does: Fill, Beside the chat, Left half, and Float to go back to its
// own size. A click on Maximise still fills or restores at once. The same
// places are reached by dragging the title bar to an edge (window.tsx), so
// there is no separate button to learn for "beside the chat".
import { useRef, useState } from "react";
import { Icons } from "@/lib/icons";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { usePrefs } from "@/lib/prefs";
import { lookOf } from "@/themes";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export type Snap = "free" | "max" | "left" | "right";

/** What each place is called, on its tile and on the drag preview. */
export const SNAP_NAMES: Record<Snap, string> = {
  max: "Fill",
  right: "Beside the chat",
  left: "Left half",
  free: "Float",
};

/** Rest this long on Maximise before the layouts show, so a passing pointer never opens them. */
const REST_MS = 450;
/** The pointer may cross the gap between the button and the layouts. */
const LEAVE_MS = 200;

/** The tile's picture: the desktop, the window lit where it would go. */
function Picture({ place }: { place: Snap }) {
  const lit = "rounded-[3px] bg-foreground/70";
  const dim = "rounded-[3px] bg-foreground/15";
  return (
    <span aria-hidden className="grid h-12 w-20 grid-cols-2 gap-1 rounded-md bg-wash p-1">
      {place === "max" ? <span className={cn(lit, "col-span-2")} /> : null}
      {place === "right" ? (
        <>
          {/* The chat keeps the left: its lines, as the transcript reads. */}
          <span className={cn(dim, "flex flex-col justify-center gap-1 bg-transparent px-1")}>
            <span className="h-0.5 w-full rounded-full bg-foreground/30" />
            <span className="h-0.5 w-3/4 rounded-full bg-foreground/30" />
            <span className="h-0.5 w-full rounded-full bg-foreground/30" />
          </span>
          <span className={lit} />
        </>
      ) : null}
      {place === "left" ? (
        <>
          <span className={lit} />
          <span className={dim} />
        </>
      ) : null}
      {place === "free" ? (
        <span className="col-span-2 grid place-items-center">
          <span className={cn(lit, "h-7 w-11")} />
        </span>
      ) : null}
    </span>
  );
}

/** The places a window can take: where windows stand side by side (themes Look.tiles) the halves
 *  are the desktop's to give, so it only fills or goes back among them. */
export const placesOf = (tiles: boolean): Snap[] => (tiles ? ["max", "free"] : ["max", "right", "left", "free"]);

export function SnapLayouts({ snap, tiles, onSnap }: { snap: Snap; tiles: boolean; onSnap: (place: Snap) => void }) {
  const { Maximise, Restore } = lookOf(usePrefs().theme.look).controls ?? Icons;
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const later = (fn: () => void, ms: number) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(fn, ms);
  };
  const stay = () => timer.current && clearTimeout(timer.current);
  const places = placesOf(tiles);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={snap === "max" ? "Restore. Rest here, or press down, for layouts" : "Maximise. Rest here, or press down, for layouts"}
          // A click fills or restores at once; the layouts open on rest or ↓, never on the click.
          onClick={(event) => {
            event.preventDefault();
            stay();
            setOpen(false);
            onSnap(snap === "max" ? "free" : "max");
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setOpen(true);
            }
          }}
          onPointerEnter={() => later(() => setOpen(true), REST_MS)}
          onPointerLeave={() => later(() => setOpen(false), LEAVE_MS)}
          className="text-muted-foreground max-md:hidden"
        >
          {snap === "max" ? <Restore /> : <Maximise />}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={6}
        onPointerEnter={stay}
        onPointerLeave={() => later(() => setOpen(false), LEAVE_MS)}
        className="w-auto p-2"
      >
        <p className="px-1 pb-2 text-xs text-muted-foreground">Snap this window</p>
        <div role="group" aria-label="Layouts" className="grid grid-cols-2 gap-1">
          {places.map((place) => (
            <Button
              key={place}
              variant="ghost"
              aria-pressed={snap === place}
              onClick={() => {
                setOpen(false);
                onSnap(place);
              }}
              className={cn("h-auto flex-col gap-2 px-2 py-2 font-normal", snap === place && "bg-wash")}
            >
              <Picture place={place} />
              <span className="text-xs text-muted-foreground">{SNAP_NAMES[place]}</span>
            </Button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
