// The one table: every tabular list wears the same framed surface.
// `DataTable` owns the frame (card, optional head band with title · count ·
// actions, optional foot band for paging or a note), the header wash, the row
// rhythm and the scroll — the leaf only decides columns and rows.
// Text columns truncate via `TRUNCATE`, numbers right-align via `NUMERIC`, a
// missing value is `<Nil/>`, a row that opens a record wears `<RowLink>`, and
// a table read in groups breaks with `<GroupRow>`.
// Empty / error states stay outside the frame, as `EmptyState` / `ErrorState`.
import Link from "next/link";
import { cn } from "@/lib/utils";
import { Table, TableCell, TableRow } from "@/components/ui/table";

/** Min-width scale — pick by column count, not by leaf. */
export const DATA_TABLE_MIN_WIDTH = {
  /** 4–6 narrow columns (ledger, executions). */
  default: "max-md:min-w-[44rem]",
  /** 4–5 columns with a filter bar (ledger with origin). */
  cozy: "max-md:min-w-[40rem]",
  /** 6–8 columns (episodes, frontier). */
  wide: "min-w-[640px]",
  /** 8–10 columns (grading, search profiles). */
  extra: "min-w-[720px]",
  /** 12+ columns (task coordinates). */
  dense: "min-w-[980px]",
} as const;

/** Numeric cell: right-aligned mono with tabular figures. */
export const NUMERIC = "text-right font-mono text-xs tabular-nums";
/** Muted numeric (counts, attempts, secondary figures). */
export const NUMERIC_MUTED = "text-right font-mono text-xs text-muted-foreground tabular-nums";
/** Truncating text cell: single line, ellipsis, keeps the row to one line. */
export const TRUNCATE = "max-w-0 truncate";
/** Mono identifier cell (id, slug, hash, model). */
export const MONO = "font-mono text-xs";
/** A prose cell: wraps, reads at the table's size, muted. */
export const PROSE = "whitespace-normal py-2.5 leading-5 text-muted-foreground";

// Row rhythm, set once on the frame so every table breathes the same:
// comfortable for record lists, compact for instrument grids.
const DENSITY = {
  comfortable: "[&_td]:h-11",
  compact: "[&_td]:h-9 [&_th]:h-8",
} as const;

export function DataTable({
  minWidth = DATA_TABLE_MIN_WIDTH.default,
  density = "comfortable",
  title,
  meta,
  actions,
  footer,
  className,
  children,
}: {
  minWidth?: string;
  density?: keyof typeof DENSITY;
  /** Names the table inside its own frame — for a table that stands alone. */
  title?: React.ReactNode;
  /** Trailing ink beside the title: a count, a window. */
  meta?: React.ReactNode;
  /** Controls for the head band's right edge. */
  actions?: React.ReactNode;
  /** The foot band: paging, a legend, a footnote. */
  footer?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  const head = title || meta || actions;
  return (
    <div
      data-slot="data-table"
      className={cn(
        "overflow-hidden rounded-lg border border-border bg-card text-card-foreground shadow-card",
        DENSITY[density],
        "[&_thead]:bg-inset/60",
        // On a phone the table scrolls sideways; its first column stays put
        // so a row never loses its name.
        "max-md:[&_tr>*:first-child]:sticky max-md:[&_tr>*:first-child]:left-0 max-md:[&_tr>*:first-child]:z-[1] max-md:[&_td:first-child]:bg-card max-md:[&_th:first-child]:bg-inset",
        className,
      )}
    >
      {head ? (
        <div className="flex min-h-11 items-center gap-3 border-b border-border px-4 py-2">
          {title ? <h3 className="font-display text-sm text-foreground">{title}</h3> : null}
          {meta ? <span className="font-mono text-xs text-muted-foreground tabular-nums">{meta}</span> : null}
          {actions ? <div className="ml-auto flex items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
      <Table className={minWidth}>{children}</Table>
      {footer ? (
        <div className="border-t border-border px-4 py-2 text-xs leading-5 text-muted-foreground">
          {footer}
        </div>
      ) : null}
    </div>
  );
}

/** The first cell of a row that opens a record: the link stretches over the
 *  whole row, so the row is the target, not just the word. Other links or
 *  buttons in the row sit above it (`relative z-10`). */
export function RowLink({
  href,
  scroll,
  className,
  children,
}: {
  href: string;
  /** false keeps the scroll — a row that opens a side panel over the list. */
  scroll?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      scroll={scroll}
      className={cn(
        "font-medium text-foreground after:absolute after:inset-0 after:content-[''] group-hover/row:underline",
        className,
      )}
    >
      {children}
    </Link>
  );
}

/** The row class a `<RowLink>` row wears — positioned, so the link can stretch. */
export const LINK_ROW = "group/row relative cursor-pointer";

/** A row's actions cell content: above the row's link, and with a mouse shown
 *  only on the hovered or focused row; on touch it stays visible. */
export const ROW_ACTIONS =
  "relative z-10 flex justify-end transition-opacity pointer-fine:opacity-0 pointer-fine:group-hover/row:opacity-100 pointer-fine:focus-within:opacity-100";

/** A group break inside one table: a quiet label row spanning every column. */
export function GroupRow({
  colSpan,
  children,
  meta,
}: {
  colSpan: number;
  children: React.ReactNode;
  meta?: React.ReactNode;
}) {
  return (
    <TableRow className="bg-inset/40 hover:bg-inset/40">
      <TableCell colSpan={colSpan} className="h-8! label-sm text-foreground">
        {children}
        {meta ? <span className="ml-2 font-mono font-normal text-muted-foreground">{meta}</span> : null}
      </TableCell>
    </TableRow>
  );
}

/** The one spelling of "no value" in a cell. */
export function Nil() {
  return <span className="text-faint">—</span>;
}
