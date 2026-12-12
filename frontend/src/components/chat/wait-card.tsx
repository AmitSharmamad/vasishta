"use client";

// Every moment the agent stops for a person — a credential, a sign-in, a
// question, a tool call to allow, a folder to read, an approval, a webhook
// stage — wears this one card: one saffron mark for what is asking (it waits
// on you), one sentence; the fix in the body; Cancel first and the main action
// last. No bands or dividers inside: one surface, 16px in, 16px between. Live, it rises in with one saffron ring and keeps a
// faint saffron edge until it is answered. Answered, it becomes `Settled` —
// one line saying what you did. Long words never make it long: the sentence
// keeps to two lines, and a reason or a review folds to three (Folded).
import { useState, type ReactNode } from "react";
import { Icons } from "@/lib/icons";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

/** Words past this many fold to three lines behind Show all. */
const LONG_WORDS = 280;

export function WaitCard({
  glyph,
  who,
  sentence,
  aside,
  actions,
  live = true,
  children,
}: {
  /** What is asking — a service's mark or a tool's glyph. */
  glyph?: ReactNode;
  who: ReactNode;
  sentence: ReactNode;
  /** Quiet links at the header's right edge. */
  aside?: ReactNode;
  /** The footer: Cancel first, the main action last. */
  actions?: ReactNode;
  /** Still waiting — the saffron ring and edge. */
  live?: boolean;
  children?: ReactNode;
}) {
  return (
    <section
      className={cn(
        "flex flex-col gap-4 rounded-xl border bg-card p-4 shadow-card",
        live ? "gate-arrive border-accent/40" : "border-border",
      )}
    >
      {/* One mark, not two: what is asking, in the saffron of a person's turn. */}
      <header className="flex min-h-7 items-center gap-2">
        <span
          className={cn(
            "grid size-7 shrink-0 place-items-center rounded-full [&_svg]:size-3.5",
            live ? "bg-accent/15 text-accent" : "bg-secondary text-muted-foreground",
          )}
          aria-hidden
        >
          {glyph ?? <Icons.NeedsYou />}
        </span>
        <p className="line-clamp-2 min-w-0 flex-1 text-ui text-muted-foreground">
          <span className="font-medium text-foreground">{who}</span> {sentence}
        </p>
        {aside ? <span className="flex shrink-0 items-center gap-2">{aside}</span> : null}
      </header>
      {children ? <div className="flex flex-col gap-3">{children}</div> : null}
      {actions ? <footer className="flex flex-wrap items-center justify-end gap-2">{actions}</footer> : null}
    </section>
  );
}

/** A wait's long words (a reason, a review): three lines, and Show all for the rest. */
export function Folded({ text, className }: { text: string; className?: string }) {
  const [whole, setWhole] = useState(false);
  const long = text.length > LONG_WORDS;
  return (
    <>
      <p className={cn("break-words whitespace-pre-wrap", className, long && !whole && "line-clamp-3")}>{text}</p>
      {long ? (
        <Button
          variant="link"
          size="xs"
          onClick={() => setWhole((w) => !w)}
          aria-expanded={whole}
          className="h-auto self-start justify-self-start p-0 text-xs text-muted-foreground"
        >
          {whole ? "Show less" : "Show all"}
        </Button>
      ) : null}
    </>
  );
}

/** What a person did with a card, once it is done — one line, every card alike. */
export function Settled({
  tone = "done",
  children,
  meta,
  action,
}: {
  /** done ✓ · declined ✕ (quiet) · working (resuming). */
  tone?: "done" | "declined" | "working";
  children: ReactNode;
  meta?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex min-h-7 items-center gap-2 text-ui">
      {tone === "done" ? (
        <Icons.Check className="size-3.5 shrink-0 text-success" aria-hidden />
      ) : tone === "declined" ? (
        <Icons.Error className="size-3.5 shrink-0 text-faint" aria-hidden />
      ) : (
        <span className="working inline-grid size-3.5 shrink-0 place-items-center leading-none text-muted-foreground" aria-hidden />
      )}
      <span className="min-w-0 flex-1 text-foreground">{children}</span>
      {meta ? <span className="shrink-0 text-xs text-faint">{meta}</span> : null}
      {action}
    </div>
  );
}
