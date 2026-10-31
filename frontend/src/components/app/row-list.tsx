// The table's sibling for records that read as rows, not columns — a
// subscription, a memory, a notification: a title line, a meta line, a state
// and actions at the right edge. Same frame as `DataTable` (card, hairlines,
// the hover wash), so a list and a table on two leaves look like one family.
import { cn } from "@/lib/utils";

export function RowList({
  title,
  meta,
  actions,
  footer,
  ordered = false,
  className,
  children,
}: {
  /** A ranked list (search results) reads as an `<ol>`. */
  ordered?: boolean;
  title?: React.ReactNode;
  meta?: React.ReactNode;
  actions?: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  const head = title || meta || actions;
  return (
    <div
      data-slot="row-list"
      className={cn(
        "overflow-hidden rounded-lg border border-border bg-card text-card-foreground shadow-card",
        className,
      )}
    >
      {head ? (
        <div className="flex min-h-11 items-center gap-3 border-b border-border bg-inset/60 px-4 py-2">
          {title ? <h3 className="font-display text-sm text-foreground">{title}</h3> : null}
          {meta ? <span className="font-mono text-xs text-muted-foreground tabular-nums">{meta}</span> : null}
          {actions ? <div className="ml-auto flex items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
      {ordered ? (
        <ol className="divide-y divide-border-muted">{children}</ol>
      ) : (
        <ul className="divide-y divide-border-muted">{children}</ul>
      )}
      {footer ? (
        <div className="border-t border-border px-4 py-2 text-xs leading-5 text-muted-foreground">
          {footer}
        </div>
      ) : null}
    </div>
  );
}

/** One row: content left, trailing state/actions right; `href` rows lift on hover. */
export function RowItem({
  className,
  children,
  ...props
}: React.ComponentProps<"li">) {
  return (
    <li
      className={cn("group/row relative flex items-center gap-4 px-4 py-3 transition-colors hover:bg-wash", className)}
      {...props}
    >
      {children}
    </li>
  );
}
