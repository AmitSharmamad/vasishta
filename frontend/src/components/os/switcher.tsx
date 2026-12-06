"use client";

// Moving around the desktop without the dock, the window switcher:
// Alt Tab (or Alt `) shows the chat and every window, most recent first;
// Tab again steps on, Shift Tab back, and letting go of Alt brings the
// chosen one forward.
import type { IconType } from "@/lib/icons";
import { cn } from "@/lib/utils";

export type Choice = { key: string; title: string; app: string; Icon: IconType };

export function Switcher({ choices, at }: { choices: Choice[]; at: number }) {
  return (
    <div data-os-system role="listbox" aria-label="Windows" className="absolute top-1/2 left-1/2 z-50 flex -translate-1/2 gap-3 rounded-2xl border border-border bg-popover/95 p-4 shadow-raised backdrop-blur-md">
      {choices.map(({ key, title, app, Icon }, i) => (
        <div
          key={key}
          role="option"
          aria-selected={i === at}
          className={cn("flex w-36 flex-col items-center gap-2 rounded-xl p-3 text-ui", i === at ? "bg-wash text-foreground" : "text-muted-foreground")}
        >
          <span className="relative h-20 w-full overflow-hidden rounded-lg border border-border bg-card shadow-card">
            <span className="absolute inset-x-0 top-0 h-2.5 bg-popover" />
            <span className="absolute inset-x-3 top-5 h-1.5 rounded-full bg-secondary" />
            <span className="absolute top-8 left-3 h-1.5 w-2/3 rounded-full bg-secondary" />
          </span>
          <span data-app-art data-app={app} className="-mt-7 grid size-9 place-items-center rounded-lg bg-secondary text-foreground shadow-raised [&_svg]:size-5!">
            <Icon />
          </span>
          <span className="w-full truncate text-center">{title}</span>
        </div>
      ))}
    </div>
  );
}
