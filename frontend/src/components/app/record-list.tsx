// The one list of records you open, shared by the settings pages and the
// lists (memories, subscriptions, services, tools): one card, a row each. A
// row is a glyph on a quiet tile, the record's name, one muted line of what
// matters about it, then a state only when it is out of the ordinary, an
// action on hover or focus (always on touch), and the chevron that says the
// row opens. The card's foot band carries the count and the pager.
//
// A list whose records share a few categorical values (what a trigger does,
// its state) gives each its own column: `head` names the columns once over the
// rows, and each row's `cells` sit under them at the same widths, an icon each
// (components/app/state-icon.tsx). Without `head` a list reads as before.
import Link from "next/link";
import { Icons } from "@/lib/icons";
import { Menu, type MenuItem } from "@/components/app/menu";
import { cn } from "@/lib/utils";

/** A list's column head: the name column's word, then each cell column's word
 *  and width (the same class its rows' cells take), and the action slot's width. */
export type RecordHead = { name: string; cells: { label: string; className: string }[]; action?: string };

export function RecordList({
  label,
  footer,
  head,
  className,
  children,
}: {
  /** The list's accessible name. */
  label?: string;
  /** The foot band: the count and the pager. */
  footer?: React.ReactNode;
  /** Names the columns once, over the rows; rows then pass `cells` and `actionClassName`. */
  head?: RecordHead;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("overflow-hidden rounded-lg border border-border bg-card shadow-card", className)}>
      {head ? (
        // Seen, not read: each cell names itself to a screen reader. Gone in a window's Grid view.
        <div
          data-slot="record-head"
          aria-hidden
          className="flex items-center gap-4 border-b border-border px-4 py-2 text-xs text-muted-foreground max-sm:gap-3 max-sm:px-3 [[data-os-view=grid]_&]:hidden"
        >
          <span className="min-w-0 flex-1">{head.name}</span>
          {head.cells.map((cell) => (
            <span key={cell.label} className={cn("shrink-0 text-center", cell.className)}>
              {cell.label}
            </span>
          ))}
          {head.action ? <span className={cn("shrink-0", head.action)} /> : null}
          <span className="size-4 shrink-0 max-sm:hidden" />
        </div>
      ) : null}
      <ul data-slot="record-list" aria-label={label} className="divide-y divide-border">
        {children}
      </ul>
      {footer ? <div className="border-t border-border px-4 py-2 text-xs leading-5 text-muted-foreground">{footer}</div> : null}
    </div>
  );
}

export function RecordRow({
  href,
  scroll,
  icon,
  title,
  meta,
  state,
  action,
  selected,
  muted,
  long,
  cells,
  actionClassName,
  menu,
}: {
  href: string;
  /** false keeps the scroll: a row that opens a side panel over the list. */
  scroll?: boolean;
  /** The glyph on the row's tile. */
  icon: React.ReactNode;
  title: React.ReactNode;
  /** One muted line: what matters about the record. */
  meta?: React.ReactNode;
  /** A state only when it is not the normal one, or the step the record owes; always shown. */
  state?: React.ReactNode;
  /** One action, above the row's link. */
  action?: React.ReactNode;
  selected?: boolean;
  /** A record that no longer acts (stopped): its name recedes. */
  muted?: boolean;
  /** The title is a sentence, not a name (a memory): regular weight, up to two
   *  lines, so a list of them reads as text instead of a wall of bold. */
  long?: boolean;
  /** One per column the list's `head` names, each at that column's width. */
  cells?: { node: React.ReactNode; className: string }[];
  /** The action slot's width, the same as the head's, so the columns line up row to row. */
  actionClassName?: string;
  /** The row's right-click menu (components/app/menu.tsx). */
  menu?: MenuItem[];
}) {
  const row = (
    <li
      data-slot="record-row"
      data-state={selected ? "selected" : undefined}
      // The link's focus ring is drawn on the whole row it stretches over.
      className="group/record relative flex items-center gap-4 px-4 py-3 transition-colors max-sm:gap-3 max-sm:px-3 hover:bg-wash data-[state=selected]:bg-wash has-[a:focus-visible]:bg-wash has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring/60 has-[a:focus-visible]:ring-inset"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-secondary text-muted-foreground transition-colors group-hover/record:text-foreground [&_svg]:size-4">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <Link
          href={href}
          scroll={scroll}
          aria-current={selected ? "true" : undefined}
          className={cn(
            "block text-sm after:absolute after:inset-0 after:content-[''] focus-visible:outline-none",
            long ? "line-clamp-2 leading-5 font-normal" : "truncate font-medium",
            muted ? "text-muted-foreground" : "text-foreground",
          )}
        >
          {title}
        </Link>
        {meta ? <span className="mt-0.5 line-clamp-2 text-ui text-muted-foreground">{meta}</span> : null}
      </span>
      {/* Above the row's link, so a step it owes (Connect) stays its own click. */}
      {state ? <span className="relative z-10 shrink-0">{state}</span> : null}
      {/* The columns: above the row's link too, so each icon's tooltip is reached by pointer and keyboard. */}
      {cells?.map((cell, i) => (
        <span
          key={i}
          data-slot="record-cell"
          className={cn("relative z-10 flex shrink-0 justify-center [[data-os-view=grid]_&]:w-auto", cell.className)}
        >
          {cell.node}
        </span>
      ))}
      {action || actionClassName ? (
        <span
          className={cn(
            "relative z-10 shrink-0 transition-opacity pointer-fine:opacity-0 pointer-fine:group-hover/record:opacity-100 pointer-fine:focus-within:opacity-100",
            actionClassName && ["flex justify-end [[data-os-view=grid]_&]:w-auto [[data-os-view=grid]_&]:justify-center", actionClassName],
          )}
        >
          {action}
        </span>
      ) : null}
      <Icons.ChevronRight
        data-slot="record-chevron"
        className="size-4 shrink-0 text-faint transition-transform group-hover/record:translate-x-0.5 group-hover/record:text-foreground max-sm:hidden"
        aria-hidden
      />
    </li>
  );
  return menu ? <Menu items={menu}>{row}</Menu> : row;
}
