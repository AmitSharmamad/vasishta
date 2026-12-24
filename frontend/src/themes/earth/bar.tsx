"use client";

// The scene's own buttons in the desktop's bar: the four views, and what the agent brought
// together, offered until it is taken.
import { Working } from "@/components/motion";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Icons } from "@/lib/icons";
import { cn } from "@/lib/utils";
import { counted } from "./outside";
import type { Opening } from "./house/use-house";
import { LINE, stepFrom, type View } from "./views";

/** The keys that go from one view to another, where a single step does. */
function keysTo(to: View, from: View): string {
  if (to.at === from.at) return "";
  if (stepFrom(from, "out").at === to.at) return " · Alt -";
  if (stepFrom(from, "in").at === to.at) return " · Alt +";
  return "";
}

function Views({ view, opening, onView }: { view: View; opening: Opening; onView: (view: View) => void }) {
  const at = view.at === "service" ? "universe" : view.at;
  return (
    <nav aria-label="Views" className="flex shrink-0 gap-1">
      {LINE.map(({ view: to, name, Icon }) => (
        <Tooltip key={name}>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon-lg" aria-label={name} aria-current={to.at === at ? "page" : undefined} onClick={() => onView(to)} className={cn(to.at === at ? "bg-wash text-foreground" : "text-muted-foreground")}>
              {to.at === "house" && opening === "opening" ? <Working label="Opening the house" /> : <Icon aria-hidden />}
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">
            {to.at === "house" && opening === "failed" ? "The house did not open. Press to try again." : name}
            {keysTo(to, view)}
          </TooltipContent>
        </Tooltip>
      ))}
    </nav>
  );
}

export function BarButtons({ view, opening, offered, onView, onTake }: { view: View; opening: Opening; offered: number; onView: (view: View) => void; onTake: () => void }) {
  return (
    <>
      {offered ? (
        <Button variant="outline" size="sm" onClick={onTake} className="rise shrink-0">
          <Icons.Rings aria-hidden className="text-(--agent)" />
          {counted(offered, "thing", "things")} brought together
        </Button>
      ) : null}
      <Views view={view} opening={opening} onView={onView} />
    </>
  );
}
