// Label / value pairs — a record's facts, one setting everywhere. Values set
// in the interface face; pass `mono: true` for an id, a path, a hash.
import { cn } from "@/lib/utils";

export type MetaItem =
  | [React.ReactNode, React.ReactNode]
  | [React.ReactNode, React.ReactNode, { mono?: boolean }];

export function MetaList({ items, className }: { items: MetaItem[]; className?: string }) {
  return (
    <dl className={cn("grid gap-3", className)}>
      {items.map(([label, value, opts], i) => (
        <div key={i} className="grid gap-0.5">
          <dt className="label-sm">{label}</dt>
          <dd
            className={cn(
              "text-ui leading-5 break-words text-foreground",
              opts?.mono && "font-mono text-xs",
            )}
          >
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
