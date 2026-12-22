"use client";

// A pane beside the talk: the Tool of Thoughts, or a forked chat (forks.tsx). Closed until asked
// for. Its bar names what it holds, widens it over the talk and closes it.
import type { ReactNode } from "react";
import { Icons } from "@/lib/icons";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export function Beside({
  label,
  title,
  covers,
  onWiden,
  onClose,
  children,
}: {
  /** What it holds, for a screen reader. */
  label: string;
  title: ReactNode;
  /** Drawn over the talk, on its whole width. */
  covers: boolean;
  /** Widens it, or gives the talk its place back; none where it always covers the talk. */
  onWiden?: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <section aria-label={label} className={cn("flex min-h-0 flex-1 flex-col bg-background", covers && "absolute inset-0 z-30")}>
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-border pr-4 pl-6">
        <h2 className="type-h4 flex min-w-0 items-center gap-2">{title}</h2>
        <span className="flex-1" />
        {onWiden ? (
          <Button variant="ghost" size="icon-sm" onClick={onWiden} aria-label={covers ? "Back beside the chat" : "Whole width"} className="text-muted-foreground">
            {covers ? <Icons.Shrink aria-hidden /> : <Icons.Enlarge aria-hidden />}
          </Button>
        ) : null}
        <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label={`Close ${label}`} className="tap text-muted-foreground">
          <Icons.Close aria-hidden />
        </Button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    </section>
  );
}
