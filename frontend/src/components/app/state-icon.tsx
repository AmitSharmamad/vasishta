"use client";

// A list's icon columns (the Hybrid list): a value that repeats across rows
// (what a trigger does, its state) is one icon, its word in a tooltip on hover
// and keyboard focus and for screen readers; a value that is the record's own
// (its name, its time) stays words in the row. A state that needs the person
// (lib/status.ts needsYou) is never an icon alone: it is its word, tinted in
// its tone ("Failed, check it").
import { Icons, type IconType } from "@/lib/icons";
import { needsYou, stateWord, toneOf, TONE_TEXT, type Tone } from "@/lib/status";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

const STATE_GLYPH: Record<Tone, IconType> = {
  success: Icons.StateOk,
  warning: Icons.StateWarn,
  danger: Icons.Error,
  paused: Icons.StatePaused,
  info: Icons.StateBusy,
  neutral: Icons.StateOff,
};

/** One icon in a column: focusable, named, its word in a tooltip. */
export function ColumnIcon({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          role="img"
          tabIndex={0}
          aria-label={label}
          className={cn(
            "grid size-8 place-items-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-4",
            className,
          )}
        >
          {children}
        </span>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

/** A record's state in its column: an icon in its tone, or, when it needs the person, its words. */
export function StateIcon({ state }: { state: string }) {
  const tone = toneOf(state);
  const word = stateWord(state);
  if (needsYou(state)) {
    const Glyph = STATE_GLYPH[tone];
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap [&_svg]:size-3.5",
          TONE_TEXT[tone],
          tone === "danger" ? "bg-danger/10" : "bg-warning/10",
        )}
      >
        <Glyph aria-hidden />
        {word}
      </span>
    );
  }
  const Glyph = STATE_GLYPH[tone];
  return (
    <ColumnIcon label={word} className={TONE_TEXT[tone]}>
      <Glyph aria-hidden />
    </ColumnIcon>
  );
}
