// A state as a dot: success may breathe (the one live thing in the chrome),
// every other tone holds still in its colour. Pair it with a word; the dot
// alone is a colour, and colour alone is not information.
import { TONE_FILL, type Tone } from "@/lib/status";
import { cn } from "@/lib/utils";

export type { Tone };

export function StatusDot({
  tone,
  pulse = false,
  className,
}: {
  tone: Tone;
  /** Breathe — for the one live thing in the chrome, not for every green dot. */
  pulse?: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-block size-2 shrink-0 rounded-full",
        TONE_FILL[tone],
        pulse && tone === "success" && "pulse-live",
        className,
      )}
    />
  );
}
