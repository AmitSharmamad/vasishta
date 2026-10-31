// The one link-tab row: navigation between sibling leaves (benchmark lanes,
// docs sections, a record's faces) wears one underline — active link
// underlined, the rest muted. Filters keep `FilterChips` (pill); tabs never
// invent a third visual.
import Link from "next/link";
import { CountBadge } from "./count-badge";
import { cn } from "@/lib/utils";

export type NavTab = {
  href: string;
  label: React.ReactNode;
  /** Extra trailing ink, e.g. a task count. */
  meta?: React.ReactNode;
  current?: boolean;
  dimmed?: boolean;
};

export function NavTabs({ tabs, label }: { tabs: NavTab[]; label: string }) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-x-6 gap-y-1 border-b border-border max-md:flex-nowrap max-md:overflow-x-auto max-md:[scrollbar-width:none]">
      {tabs.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={t.current ? "page" : undefined}
          className={cn(
            "relative inline-flex items-center px-1 pt-1 pb-2 text-sm font-medium whitespace-nowrap transition-colors",
            t.current ? "text-foreground" : "text-muted-foreground hover:text-foreground",
            t.dimmed && !t.current && "opacity-60",
            // the underline — same recipe as ui/tabs variant=line
            "after:absolute after:inset-x-0 after:bottom-[-1px] after:h-0.5 after:bg-foreground after:transition-opacity",
            t.current ? "after:opacity-100" : "after:opacity-0",
          )}
        >
          {t.label}
          {typeof t.meta === "number" ? (
            <span className="ml-1.5">
              <CountBadge value={t.meta} active={t.current} />
            </span>
          ) : t.meta ? (
            <span className="ml-1.5 text-muted-foreground">{t.meta}</span>
          ) : null}
        </Link>
      ))}
    </nav>
  );
}
