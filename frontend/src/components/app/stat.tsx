// A number with its name: the tile a dashboard row is made of.
import { cn } from "@/lib/utils";

export function Stat({
  label,
  value,
  note,
  className,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  note?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("rounded-lg border border-border bg-card px-4 py-3 shadow-card", className)}>
      <p className="label-sm">{label}</p>
      <p className="mt-1 font-display text-2xl leading-8 text-foreground tabular-nums">{value}</p>
      {note ? <p className="mt-0.5 text-xs text-muted-foreground">{note}</p> : null}
    </div>
  );
}
