// The one filter row: a few choices as ghost buttons, the active one secondary,
// each a Link so the filter rides the URL and the leaf stays a server
// component. No hooks — the caller decides which value is active.
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { CountBadge } from "@/components/app/count-badge";

export function FilterChips<V extends string>({
  options,
  active,
  href,
  label = "Filter",
}: {
  options: readonly { value: V; label: string; count?: number }[];
  active: V;
  /** The URL a chip navigates to. */
  href: (value: V) => string;
  /** The group's accessible name. */
  label?: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1 max-md:flex-nowrap max-md:overflow-x-auto max-md:[scrollbar-width:none]" role="group" aria-label={label}>
      {options.map((o) => (
        <Button
          key={o.value}
          asChild
          size="sm"
          variant={active === o.value ? "secondary" : "ghost"}
          className="max-md:h-9"
        >
          <Link href={href(o.value)} aria-current={active === o.value ? "true" : undefined}>
            {o.label}
            {o.count !== undefined ? <CountBadge value={o.count} active={active === o.value} /> : null}
          </Link>
        </Button>
      ))}
    </div>
  );
}
