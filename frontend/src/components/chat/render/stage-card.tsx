"use client";

// What an answer shows for a thing that lives on the stage: a player, a map,
// a document, a file. One card for all of them, so the transcript reads as
// the conversation and the thing itself gets the stage's room. The card says
// whether it is on the stage now; a click brings it there.
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { stillness } from "@/lib/appearance";
import { Icons } from "@/lib/icons";
import { Mark } from "@/lib/marks";
import { Button } from "@/components/ui/button";
import { Menu, type MenuItem } from "@/components/app/menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/** The glyph a stage thing wears, by the component that draws it: on its
 *  card, on its tab. */
export function stageGlyph(view: string): ReactNode {
  switch (view) {
    case "YouTube":
      return <Mark slug="google-youtube" />;
    case "Vimeo":
    case "Video":
      return <Icons.FileVideo aria-hidden />;
    case "Spotify":
    case "Audio":
      return <Icons.FileAudio aria-hidden />;
    case "GoogleMap":
      return <Icons.Map aria-hidden />;
    case "GoogleCalendar":
      return <Icons.Schedule aria-hidden />;
    case "GoogleSheet":
    case "Spreadsheet":
      return <Icons.FileSheet aria-hidden />;
    case "Pptx":
      return <Icons.FileSlides aria-hidden />;
    case "GoogleDrive":
      return <Icons.Folder aria-hidden />;
    case "Image":
      return <Icons.FileImage aria-hidden />;
    case "TextFile":
      return <Icons.FileCode aria-hidden />;
    case "Html":
      return <Icons.Web aria-hidden />;
    case "Excalidraw":
      return <Icons.FileSketch aria-hidden />;
    default:
      return <Icons.FileText aria-hidden />;
  }
}

/** True from the md breakpoint up, where the stage sits beside the chat; on a
 *  phone a player stays in the answer instead of covering the conversation.
 *  A wider query asks the same of another breakpoint (the Tool of Thoughts: lg). */
const WIDE = "(min-width: 768px)";
export function useWide(query: string = WIDE): boolean {
  return useSyncExternalStore(
    (fn) => {
      const q = window.matchMedia(query);
      q.addEventListener("change", fn);
      return () => q.removeEventListener("change", fn);
    },
    () => window.matchMedia(query).matches,
    () => true,
  );
}

export function StageCard({
  view,
  title,
  kind,
  showing,
  onOpen,
  onWindow,
}: {
  /** The component that draws it, for its glyph. */
  view: string;
  title: string;
  /** What it is, in words: "YouTube", "Google Doc", "PDF". */
  kind: string;
  /** On the stage right now. */
  showing: boolean;
  onOpen: () => void;
  /** Opens it in its app's window instead; given, the card offers both as icons. */
  onWindow?: () => void;
}) {
  const ref = useFlightToStage(showing);
  const face = (
    <>
      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-secondary text-muted-foreground transition-colors group-hover/card:text-foreground [&_svg]:size-4.5">
        {stageGlyph(view)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-foreground">{title}</span>
        <span className="block text-xs text-muted-foreground">{kind}</span>
      </span>
    </>
  );
  const onStage = (
    <span className="flex shrink-0 items-center gap-2 text-xs text-foreground">
      <span className="pulse-live size-1.5 rounded-full bg-success" aria-hidden />
      On the stage
    </span>
  );
  // A right click: onto the stage as a click does, or into its app's window.
  const menu: MenuItem[] = [
    { label: "Open on the stage", primary: true, onSelect: onOpen },
    ...(onWindow ? [{ label: "Open in its app", onSelect: onWindow }] : []),
  ];
  const frame = cn(
    "group/card rise w-full max-w-md rounded-xl border border-border bg-card shadow-card",
    "transition-[border-color,background-color] duration-200 hover:border-foreground/20 hover:bg-card",
    showing && "border-foreground/15",
  );
  if (onWindow) {
    return (
      <Menu label={title} items={menu}>
        <div ref={ref as React.Ref<HTMLDivElement>} className={cn(frame, "flex items-center gap-1 p-2 pr-2")}>
          <div className="flex min-w-0 flex-1 items-center gap-3">{face}</div>
          {showing ? onStage : null}
          <Opener tip="Open beside the chat" label={`Open ${title} beside the chat`} onClick={onOpen}>
            <Icons.OpenPanel />
          </Opener>
          <Opener tip="Open in a window" label={`Open ${title} in a window`} onClick={onWindow}>
            <Icons.Window />
          </Opener>
        </div>
      </Menu>
    );
  }
  return (
    <Menu label={title} items={menu}>
      <Button
        ref={ref as React.Ref<HTMLButtonElement>}
        type="button"
        variant="ghost"
        onClick={onOpen}
        aria-label={showing ? `${title}, on the stage` : `Open ${title} on the stage`}
        className={cn(frame, "h-auto justify-start gap-3 p-2 pr-4 text-left font-normal")}
      >
        {face}
        {showing ? (
          onStage
        ) : (
          <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground transition-colors group-hover/card:text-foreground">
            Open
            <Icons.ArrowRight className="size-3.5 transition-transform duration-200 group-hover/card:translate-x-0.5" aria-hidden />
          </span>
        )}
      </Button>
    </Menu>
  );
}

/** One of a card's two ways to open its thing: an icon, named by its tooltip. */
function Opener({ tip, label, onClick, children }: { tip: string; label: string; onClick: () => void; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button type="button" variant="ghost" size="icon" aria-label={label} onClick={onClick} className="text-muted-foreground hover:text-foreground">
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{tip}</TooltipContent>
    </Tooltip>
  );
}

/** The card's flight: when its thing goes onto the stage, a copy of the card
 *  lifts out of the answer and travels to the stage as it opens, so you see
 *  where it went. The card itself stays. Not under reduced motion. */
function useFlightToStage(showing: boolean) {
  const ref = useRef<HTMLElement>(null);
  const was = useRef(showing);
  useEffect(() => {
    const before = was.current;
    was.current = showing;
    const card = ref.current;
    if (!showing || before || !card || stillness()) return;
    let ghost: HTMLElement | null = null;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        const stage = document.querySelector("[data-stage]");
        const from = card.getBoundingClientRect();
        const to = stage?.getBoundingClientRect();
        if (!to || to.width < 160 || from.width === 0) return;
        ghost = card.cloneNode(true) as HTMLElement;
        ghost.setAttribute("aria-hidden", "true");
        ghost.removeAttribute("id");
        Object.assign(ghost.style, {
          position: "fixed",
          left: `${from.left}px`,
          top: `${from.top}px`,
          width: `${from.width}px`,
          height: `${from.height}px`,
          margin: "0",
          zIndex: "60",
          pointerEvents: "none",
        });
        document.body.appendChild(ghost);
        const dx = to.left + 24 - from.left;
        const dy = to.top + 72 - from.top;
        const flight = ghost.animate(
          [
            { transform: "none", opacity: 1 },
            { transform: `translate(${dx * 0.6}px, ${dy * 0.6 - 24}px) scale(0.98)`, opacity: 1, offset: 0.6 },
            { transform: `translate(${dx}px, ${dy}px) scale(0.94)`, opacity: 0 },
          ],
          { duration: 720, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
        );
        flight.onfinish = () => ghost?.remove();
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      ghost?.remove();
    };
  }, [showing]);
  return ref;
}
