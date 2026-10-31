// The one facts list: label left, value right — the horizontal row for a
// live status line (world, services, searcher), and the vertical stack via
// `MetaList` for record facts. One vocabulary (`label-sm` + 13px), one file,
// so settings / corpus / subscriptions stop hand-rolling three grids.
import { cn } from "@/lib/utils";
import { MetaList, type MetaItem } from "./meta-list";

/** A record's facts on the same framed surface a table wears, so a detail
 *  leaf's sections and a list leaf's table read as one family. */
export function Facts({ items, className }: { items: MetaItem[]; className?: string }) {
  return (
    <div className="rounded-lg border border-border bg-card px-4 py-4 shadow-card">
      <MetaList items={items} className={cn("gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3", className)} />
    </div>
  );
}

/** Inline status facts — world · services · searcher on one wrapping line. */
export function FactsRow({ items, className }: { items: MetaItem[]; className?: string }) {
  return (
    <dl className={cn("flex flex-wrap items-baseline gap-x-6 gap-y-1 text-ui", className)}>
      {items.map(([label, value, opts], i) => (
        <div key={i} className="flex items-baseline gap-2">
          <dt className="label-sm">{label}</dt>
          <dd className={cn("text-foreground", opts?.mono && "font-mono text-xs break-all")}>
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
