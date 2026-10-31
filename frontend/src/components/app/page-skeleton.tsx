// What a leaf shows while its server render is in flight: the real header
// (the title is known before the data is), and a body shaped like the leaf
// it stands in for, so the page settles into place instead of popping in.
// Shapes, by the page they stand in for:
//   records  a RecordList (memories, subscriptions, services, search openers)
//   settings SettingsSections (General, Tools)
//   events   a record's page: its fact line, then its events (a webhook, a timer)
//   table    a DataTable (benchmarks)
//   list     rows of text (reminders, web)
//   detail   titled sections of facts (a benchmark task, journey)
//   chat     the conversation: your line on the right, answer lines, the composer
// The skeleton fades in after a beat (.skeleton-in), so a fast load never
// flashes it; one soft light sweeps across every placeholder at once.
import { Page, PageBody, PageHeader } from "@/components/app/page";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

type Shape = "records" | "settings" | "events" | "table" | "list" | "detail" | "chat";

/** An inline placeholder — a span, so it can sit inside the header's <p> and
 *  <h1> (a `Skeleton` is a div, which phrasing content may not hold). */
export function Bar({ className }: { className?: string }) {
  return <span aria-hidden className={cn("inline-block placeholder-breathe rounded-md bg-wash", className)} />;
}

const WIDTHS = ["w-[72%]", "w-[58%]", "w-[80%]", "w-[46%]", "w-[66%]", "w-[54%]"];

function Frame({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-hidden rounded-lg border border-border bg-card shadow-card", className)}>
      {children}
    </div>
  );
}

/** The foot band a list carries: the count, the pager. */
function Foot() {
  return (
    <div className="flex h-11 items-center justify-between border-t border-border px-4">
      <Skeleton className="h-2.5 w-28" />
      <Skeleton className="h-2.5 w-14" />
    </div>
  );
}

function RecordsShape({ rows = 6 }: { rows?: number }) {
  return (
    <Frame>
      {WIDTHS.slice(0, rows).map((w, i) => (
        <div key={i} className="flex items-center gap-4 border-b border-border px-4 py-3 last:border-0">
          <Skeleton className="size-9 shrink-0" />
          <div className="grid flex-1 gap-2">
            <Skeleton className={cn("h-3 max-w-md", w)} />
            <Skeleton className="h-2.5 w-40" />
          </div>
          <Skeleton className="size-3 shrink-0 rounded-sm" />
        </div>
      ))}
      <Foot />
    </Frame>
  );
}

function SettingsShape() {
  return (
    <div className="grid gap-10">
      {[4, 3, 2].map((rows, s) => (
        <div key={s} className="grid max-w-3xl gap-3">
          <div className="grid content-start gap-2">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-2.5 w-64" />
          </div>
          <Frame>
            {Array.from({ length: rows }, (_, i) => (
              <div key={i} className="flex h-11 items-center gap-4 border-b border-border px-4 last:border-0">
                <Skeleton className="h-2.5 w-20" />
                <Skeleton className={cn("h-3 max-w-64", WIDTHS[(i + s) % WIDTHS.length])} />
              </div>
            ))}
          </Frame>
        </div>
      ))}
    </div>
  );
}

function TableShape() {
  return (
    <Frame>
      <div className="flex h-9 items-center gap-8 border-b border-border bg-inset/60 px-4">
        {[16, 12, 20, 10].map((w, i) => (
          <Skeleton key={i} className="h-2.5" style={{ width: `${w * 4}px` }} />
        ))}
      </div>
      {WIDTHS.map((w, i) => (
        <div key={i} className="flex h-11 items-center gap-8 border-b border-border-muted px-4 last:border-0">
          <Skeleton className={cn("h-3 max-w-48", w)} />
          <Skeleton className="h-3 w-16" />
          <Skeleton className="ml-auto h-3 w-12" />
        </div>
      ))}
    </Frame>
  );
}

function ListShape() {
  return (
    <Frame>
      {WIDTHS.map((w, i) => (
        <div key={i} className="flex items-center gap-4 border-b border-border-muted px-4 py-3 last:border-0">
          <div className="grid flex-1 gap-2">
            <Skeleton className={cn("h-3", w)} />
            <Skeleton className="h-2.5 w-32" />
          </div>
          <Skeleton className="h-3 w-14" />
        </div>
      ))}
    </Frame>
  );
}

function DetailShape() {
  return (
    <div className="grid gap-8">
      {[3, 2].map((rows, s) => (
        <div key={s} className="grid gap-3">
          <Skeleton className="h-3.5 w-28" />
          <Frame className="grid gap-4 px-4 py-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: rows * 2 }, (_, i) => (
              <div key={i} className="grid gap-1.5">
                <Skeleton className="h-2.5 w-16" />
                <Skeleton className={cn("h-3", WIDTHS[i % WIDTHS.length])} />
              </div>
            ))}
          </Frame>
        </div>
      ))}
    </div>
  );
}

/** The chat's reading column: a turn or two, then the composer at its foot. */
function ChatShape() {
  return (
    <div className="mx-auto flex h-full w-full max-w-3xl flex-col">
      <div className="grid min-h-0 flex-1 content-start gap-8 overflow-hidden pt-6">
        {[0, 1].map((t) => (
          <div key={t} className="grid gap-3">
            <Skeleton className={cn("ml-auto h-10 rounded-xl", t ? "w-1/3" : "w-1/2")} />
            <Skeleton className="h-3 w-24" />
            {WIDTHS.slice(t, t + 3).map((w, i) => (
              <Skeleton key={i} className={cn("h-3", w)} />
            ))}
          </div>
        ))}
      </div>
      <Skeleton className="mt-3 mb-12 h-13 w-full shrink-0 rounded-xl" />
    </div>
  );
}

const SHAPES: Record<Shape, () => React.ReactNode> = {
  records: () => <RecordsShape />,
  settings: () => <SettingsShape />,
  events: () => <ListShape />,
  table: () => <TableShape />,
  list: () => <ListShape />,
  detail: () => <DetailShape />,
  chat: () => <ChatShape />,
};

/** A shape's body alone, for the style guide's states entry. */
export function SkeletonBody({ shape }: { shape: Shape }) {
  return <div className="skeleton-in h-full">{SHAPES[shape]()}</div>;
}

export function PageSkeleton({
  title,
  shape = "table",
  toolbar,
  back,
}: {
  title: React.ReactNode;
  shape?: Shape;
  /** The header's toolbar as the page draws it: link tabs, the filter field,
   *  chips under it. `true` is the field alone. */
  toolbar?: boolean | { tabs?: boolean; chips?: number };
  /** The way back a nested leaf shows above its title. */
  back?: { href: string; label: string };
}) {
  const bar = toolbar === true ? {} : toolbar || null;
  const chat = shape === "chat";
  return (
    <Page width={chat ? "wide" : "default"} className={chat ? "h-dvh flex-none overflow-clip" : undefined}>
      <PageHeader
        compact={chat}
        back={back}
        title={title}
        meta={shape === "events" ? <Bar className="h-3 w-56 align-middle" /> : undefined}
        toolbar={
          bar ? (
            <div className="skeleton-in grid w-full gap-3">
              {bar.tabs ? (
                <div className="flex gap-6 border-b border-border pb-2">
                  <Skeleton className="h-3 w-20" />
                  <Skeleton className="h-3 w-14" />
                </div>
              ) : null}
              <Skeleton className="h-9 w-full" />
              {bar.chips ? (
                <div className="flex gap-1">
                  {Array.from({ length: bar.chips }, (_, i) => (
                    <Skeleton key={i} className={cn("h-7 rounded-md", i === 0 ? "w-10" : "w-20")} />
                  ))}
                </div>
              ) : null}
            </div>
          ) : undefined
        }
      />
      <PageBody aria-busy enter={false} className={cn("skeleton-in", chat && "flex min-h-0 flex-col pt-0 pb-0")}>
        {SHAPES[shape]()}
      </PageBody>
    </Page>
  );
}
