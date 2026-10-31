// The one frame every leaf sits in. `Page` sets the column; `PageHeader` is
// the single sticky header (eyebrow · title · a record's meta · actions, with an
// optional toolbar row for a filter or search field). Its bar spans the pane
// and its content takes the page's width, the same column as `PageBody`
// (1120 everywhere, the chat, the journey and the guide alone wide); `PageSection` spaces a titled block inside it. A route becomes
//   <Page><PageHeader …/>…</Page>
// and nothing else about its chrome is its own business.
import Link from "next/link";
import { Icons } from "@/lib/icons";
import { cn } from "@/lib/utils";
import { NavToggle } from "@/components/vasishta/shell";
import { SettingsTabs } from "@/components/vasishta/settings-nav";
import { Eyebrow } from "./eyebrow";

const WIDTHS = {
  default: "max-w-[1120px]",
  wide: "max-w-none",
} as const;

export function Page({
  width = "default",
  className,
  children,
}: {
  width?: keyof typeof WIDTHS;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <main data-slot="page" className={cn("group/page flex w-full flex-1 flex-col", className)} data-width={width}>
      {children}
    </main>
  );
}

/** The inner column: the header's and the body's, both the page's width. */
function Column({
  width,
  className,
  children,
}: {
  width: keyof typeof WIDTHS;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("mx-auto w-full px-4 sm:px-8", WIDTHS[width], className)}>
      {children}
    </div>
  );
}

export function PageHeader({
  back,
  eyebrow,
  title,
  meta,
  actions,
  toolbar,
  compact,
  className,
}: {
  /** The way up from a nested leaf: the parent page, named, above the title. */
  back?: { href: string; label: string };
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  /** @deprecated Pages carry no description: the title names the place and
   *  the list says the rest. Still accepted so older leaves compile; not drawn. */
  description?: React.ReactNode;
  /** A single record's own facts under its title (a webhook's service, what it
   *  does, its event count). Records only; never a line about the page. */
  meta?: React.ReactNode;
  /** Buttons for the right edge — primary action last. */
  actions?: React.ReactNode;
  /** A second row under the title: a search/filter field, tabs, a segmented control. */
  toolbar?: React.ReactNode;
  /** A workspace's slim bar (the chat): the title names the thing open at
   *  row size, so the work below gets the room. */
  compact?: boolean;
  className?: string;
}) {
  return (
    <header
      data-slot="page-header"
      data-toolbar={toolbar ? "" : undefined}
      className={cn(
        // pt: under an iPhone's notch when the app runs full-screen (0 elsewhere).
        // No rule under it at rest; .header-edge draws one once the page scrolls under it.
        "header-edge sticky top-0 z-20 bg-background/90 pt-[env(safe-area-inset-top)] backdrop-blur-sm",
        className,
      )}
    >
      {/* The bar spans the pane; its content takes the page's column, so the
          title, the filters and the body share one left and right edge. */}
      <Column width="wide" className={cn("group-data-[width=default]/page:max-w-[1120px]", compact ? "py-3" : "pt-(--header-pad) pb-4")}>
        {back ? (
          <Link
            data-slot="page-back"
            href={back.href}
            className="group/back mb-2 -ml-1 inline-flex items-center gap-1.5 rounded-sm px-1 text-ui text-muted-foreground transition-colors hover:text-foreground"
          >
            <Icons.ArrowLeft className="size-4 transition-transform group-hover/back:-translate-x-0.5" aria-hidden />
            {back.label}
          </Link>
        ) : null}
        <div className="flex min-h-8 items-center gap-3 md:gap-4">
          {/* Below md the rail is a drawer with no strip of its own: the
              burger that opens it rides here, ahead of the title. */}
          <NavToggle />
          <div data-slot="page-title" className="min-w-0">
            {eyebrow ? <Eyebrow>{eyebrow}</Eyebrow> : null}
            <h1 className={cn("truncate font-display text-foreground", compact ? "text-read font-medium" : "text-2xl")}>{title}</h1>
            {meta ? (
              <p data-slot="page-meta" className="truncate text-ui leading-5 text-muted-foreground max-md:line-clamp-2 max-md:whitespace-normal">{meta}</p>
            ) : null}
          </div>
          {/* The leaf's own actions; the bell rides the rail's foot. */}
          <div data-slot="page-actions" className="ml-auto flex shrink-0 items-center gap-2">{actions}</div>
        </div>
        <SettingsTabs />
        {toolbar ? <div data-slot="page-toolbar" className="mt-3">{toolbar}</div> : null}
      </Column>
    </header>
  );
}

export function PageBody({
  width = "default",
  enter = true,
  className,
  children,
}: {
  width?: keyof typeof WIDTHS;
  /** Fade the body in as the page arrives (off for the chat, which has its own motion). */
  enter?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    // Under a header that carries a toolbar (a search, filters, tabs) the body
    // starts close, so the results read as the toolbar's answer; under a bare
    // title it leaves the title room.
    <Column width={width} className={cn(enter && "page-enter", "flex-1 pt-8 pb-16 [header[data-toolbar]+&]:pt-4", className)}>
      {children}
    </Column>
  );
}

export function PageSection({
  title,
  description,
  actions,
  id,
  className,
  children,
}: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  id?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className={cn("mt-8 scroll-mt-24 first:mt-0", className)}>
      {title || actions ? (
        <div className="mb-3 flex items-end justify-between gap-4">
          <div className="min-w-0">
            {title ? (
              <h2 className="font-display text-sm leading-6 text-foreground">{title}</h2>
            ) : null}
            {description ? (
              <p className="mt-0.5 text-ui text-muted-foreground">{description}</p>
            ) : null}
          </div>
          {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}
