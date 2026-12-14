"use client";

// The agent's pane: the windows the agent's open put on the desktop sit on the right, one at a
// time under a tab each, lit in the agent's blue, while the chat keeps the left. It slides in
// with the first and away with the last. Its head says the agent works, waits on you in
// saffron, or that you took every window over, and holds Stop, which ends the turn of every
// chat that opened a window here. The windows themselves are the desktop's (window.tsx,
// docked); the pane draws only the head and the tabs over them.
import { Icons } from "@/lib/icons";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

/** One of the pane's windows: its id, its name, its app's tile, and whether you took it over. */
export type PaneTab = { key: string; title: string; app: string; taken: boolean };

/** The pane's width, which the chat on the ground gives way to (desktop.tsx). */
export const PANE_WIDTH = "min(46vw, 860px)";

export function AgentPane({
  tabs,
  front,
  waiting,
  onRaise,
  onStop,
}: {
  tabs: PaneTab[];
  /** The tab whose window is on top. */
  front: string | null;
  waiting: boolean;
  onRaise: (key: string) => void;
  onStop: () => void;
}) {
  const on = tabs.length > 0;
  /** Every window in the pane taken over: the agent's hands are out of all of them. */
  const yours = on && tabs.every((tab) => tab.taken);
  const said = waiting ? "Waiting for you" : yours ? "You took over" : "Vasishta is working";
  return (
    <aside
      aria-label="Vasishta's windows"
      aria-hidden={!on}
      data-agent-pane
      style={{ width: PANE_WIDTH }}
      className={cn(
        "absolute inset-y-0 right-0 flex flex-col border-l border-border bg-inset transition-transform duration-300 ease-(--motion-ease) motion-reduce:transition-none max-md:hidden",
        on ? "translate-x-0" : "pointer-events-none translate-x-full",
      )}
    >
      <div className="flex h-10 shrink-0 items-center gap-2 px-3 shadow-bar">
        <Icons.Rings aria-hidden className={cn("size-4", waiting ? "text-accent" : yours ? "text-muted-foreground" : "agent-breathe text-(--agent)")} />
        <span className={cn("text-ui font-medium", waiting ? "text-accent" : "text-foreground")} aria-live="polite">
          {said}
        </span>
        <span className="ml-auto text-xs text-muted-foreground">
          {tabs.length} {tabs.length === 1 ? "window" : "windows"}
        </span>
        <Button variant="outline" size="xs" onClick={onStop} disabled={!on}>
          Stop
        </Button>
      </div>
      <div role="tablist" aria-label="Windows" className="flex h-9 shrink-0 items-end gap-1 overflow-x-auto px-3">
        {tabs.map((tab) => (
          <Button
            key={tab.key}
            role="tab"
            variant="ghost"
            size="xs"
            aria-selected={tab.key === front}
            onClick={() => onRaise(tab.key)}
            className={cn(
              "h-8 max-w-56 min-w-0 shrink-0 justify-start gap-2 rounded-b-none px-3 motion-safe:animate-[rise_200ms_ease-out]",
              tab.key === front ? "bg-background text-foreground" : "text-muted-foreground",
            )}
          >
            <span data-app-icon data-app={tab.app} aria-hidden className="size-2.5 shrink-0 rounded-full bg-(--tile,var(--agent))" />
            <span className="truncate">{tab.title}</span>
            {tab.taken ? <span className="sr-only">, you are using it</span> : null}
          </Button>
        ))}
      </div>
    </aside>
  );
}
