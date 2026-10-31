// A list's foot band, the same on every list page: where you are in the
// whole on the left ("11–20 of 151 services"), the pager on the right. It is
// always there — a one-page list still says how many it holds — and a step
// that goes nowhere is a disabled control, so the pager never shifts.
import Link from "next/link";
import { Icons } from "@/lib/icons";
import { Button } from "@/components/ui/button";

export function ListFooter({
  page,
  pages,
  perPage,
  total,
  noun,
  href,
}: {
  page: number;
  pages: number;
  perPage: number;
  /** How many the list holds in all (after any filter). */
  total: number;
  /** What the rows are, plural — "services", "threads". */
  noun: string;
  href: (page: number) => string;
}) {
  const from = total === 0 ? 0 : (page - 1) * perPage + 1;
  const to = Math.min(total, page * perPage);
  return (
    <div className="flex min-h-7 items-center justify-between gap-4">
      <span className="tabular-nums">
        {total === 0 ? `No ${noun}` : `${from}–${to} of ${total.toLocaleString()} ${noun}`}
      </span>
      {pages > 1 ? (
        <nav aria-label="Pagination" className="flex items-center gap-1">
          {page > 1 ? (
            <Button asChild variant="ghost" size="icon-xs" aria-label="Previous page">
              <Link href={href(page - 1)} scroll={false}>
                <Icons.ChevronLeft />
              </Link>
            </Button>
          ) : (
            <Button variant="ghost" size="icon-xs" disabled aria-label="Previous page">
              <Icons.ChevronLeft />
            </Button>
          )}
          <span className="px-1 tabular-nums">
            {page} / {pages}
          </span>
          {page < pages ? (
            <Button asChild variant="ghost" size="icon-xs" aria-label="Next page">
              <Link href={href(page + 1)} scroll={false}>
                <Icons.ChevronRight />
              </Link>
            </Button>
          ) : (
            <Button variant="ghost" size="icon-xs" disabled aria-label="Next page">
              <Icons.ChevronRight />
            </Button>
          )}
        </nav>
      ) : null}
    </div>
  );
}
