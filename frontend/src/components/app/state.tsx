// A state, shown the one way: a dot in its tone and a plain word beside it.
// No badge, no border, no mono. The tone comes from the state word through
// lib/status.ts — a page names the state; it never picks the colour. `tone`
// is for a word the table does not know, not for overriding one it does.
import { StatusDot } from "./status-dot";
import { toneOf, type Tone } from "@/lib/status";
import { cn } from "@/lib/utils";

export { toneOf };

export function State({
  state,
  label,
  tone,
  className,
}: {
  state: string;
  /** The word shown; defaults to the state itself. */
  label?: React.ReactNode;
  tone?: Tone;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-ui text-foreground", className)}>
      <StatusDot tone={tone ?? toneOf(state)} />
      {label ?? state}
    </span>
  );
}
