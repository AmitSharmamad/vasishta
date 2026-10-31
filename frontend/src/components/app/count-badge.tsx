// The one count beside a tab or a filter chip: a quiet pill at the label's own
// size, so the number reads at a glance; brighter on the active choice.
import { cn } from "@/lib/utils";

export function CountBadge({ value, active = false }: { value: number; active?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-ui leading-none font-medium tabular-nums",
        active ? "bg-foreground/15 text-foreground" : "bg-secondary text-muted-foreground",
      )}
    >
      {value > 999 ? `${(value / 1000).toFixed(1).replace(/\.0$/, "")}k` : value}
    </span>
  );
}
