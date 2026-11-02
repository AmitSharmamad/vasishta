"use client";

// The one shape every desktop window wears (apps.ts FRAMES): the app's places
// down a sidebar, then a toolbar (the filter, a count of what shows, the sort,
// Grid/List, always in that order), then the content, which scrolls on its
// own. Everything the frame sets is the window's address, through the
// window's own router: a place is an address, the filter writes the app's own
// query, the sort writes `sort`, the view writes `view`; so Back walks them and
// the page inside reads them as it does on its own route. A list drawn with
// the shared record list turns to tiles on Grid (os.css). A window with no
// frame is its content alone.
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Icons } from "@/lib/icons";
import { Menu, copyItem } from "@/components/app/menu";
import { FRAMES, PLACES, atPlace, type Frame, type View } from "./apps";
import { appOf } from "./links";
import { linkTo, useOpenHref } from "./open";

/** Settle this long after the last keystroke before the filter moves the address. */
const QUIET_MS = 250;

export function WindowFrame({ frame: home, children }: { frame: Frame | null; children: ReactNode }) {
  const router = useRouter();
  const openHref = useOpenHref();
  const path = usePathname() ?? "/";
  const search = useSearchParams();
  const href = `${path}${search?.size ? `?${search}` : ""}`;

  if (!home) return <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>;
  // A window kept in its home app (Settings showing Services) keeps the home's
  // sections down the sidebar; the toolbar is the page's own (its filter and views).
  const own = FRAMES[appOf(path)];
  const kept = !!own && own !== home;
  const frame: Frame = kept ? own : home;
  if (frame.bare && search?.has(frame.bare)) return <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>;

  const view: View | null = frame.view ? (search?.get("view") === "grid" ? "grid" : search?.get("view") === "list" ? "list" : frame.view) : null;
  const sort = frame.sorts ? (frame.sorts.find((s) => s.value === search?.get("sort")) ?? frame.sorts[0]!) : null;
  /** The address with one query part set (or dropped when empty). */
  const withParam = (key: string, value: string) => {
    const next = new URLSearchParams(search?.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    const query = next.toString();
    return query ? `${path}?${query}` : path;
  };
  // The most specific place the window is at: the one naming the most query parts.
  const here = frame.places
    ?.filter((p) => atPlace(href, p.href) || path.startsWith(`${new URL(p.href, "http://desktop").pathname}/`))
    .sort((a, b) => new URL(b.href, "http://desktop").searchParams.size - new URL(a.href, "http://desktop").searchParams.size)[0];
  // A window at one of the places lists them all down its sidebar, as a file
  // manager does, and the place's own views (Facts, Webhooks…) ride the toolbar
  // at its right, before the sort and Grid/List; a window elsewhere (Settings)
  // keeps its own places down the sidebar.
  const placed = kept ? undefined : PLACES.find((p) => appOf(p.href) === appOf(path));
  const views = (placed || kept) && frame.places;
  // A single record (deeper than its app's own address: a webhook, a tool) has nothing to
  // filter, sort or lay out, so its window keeps the sidebar and drops the toolbar.
  const record = path.split("/").filter(Boolean).length > appOf(path).split("/").length;
  const toolbar = !record && (frame.filter || frame.sorts || frame.view || views);
  // The sidebar: the Library's places, the home's sections, or the app's own places.
  const side = placed ? PLACES : kept ? (home.places ?? []) : (frame.places ?? []);
  const sideAt = (to: string) =>
    placed ? appOf(to) === appOf(path) : kept ? atPlace(href, to) || appOf(to) === appOf(path) : to === here?.href;
  const goTo = (to: string) => router.push(view && view !== frame.view ? `${to}${to.includes("?") ? "&" : "?"}view=${view}` : to);

  return (
    <div className="flex min-h-0 flex-1">
      {side.length ? (
        <nav aria-label="Places" className="flex w-52 shrink-0 flex-col gap-1 overflow-y-auto bg-card p-2 shadow-[1px_0_0_0_var(--border)] max-md:hidden">
          {side.map(({ href: to, label, Icon }) => {
            const on = sideAt(to);
            const follow = () => (placed || kept ? router.push(to) : goTo(to));
            return (
              <Menu
                key={to}
                label={label}
                items={[
                  { label: "Open", primary: true, onSelect: follow },
                  { label: "Open in new window", onSelect: () => openHref(to, true) },
                  "rule",
                  copyItem("Copy address", linkTo(to)),
                ]}
              >
                <Button
                  variant="ghost"
                  aria-current={on ? "page" : undefined}
                  onClick={follow}
                  className={cn("h-8 justify-start gap-2 px-2 font-normal", on ? "bg-wash text-foreground" : "text-muted-foreground")}
                >
                  <Icon />
                  <span className="truncate">{label}</span>
                </Button>
              </Menu>
            );
          })}
        </nav>
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* On a phone the sidebar is hidden, so the places ride a row across the top. */}
        {placed ? (
          <nav aria-label="Places" className="flex shrink-0 gap-1 overflow-x-auto px-3 py-2 shadow-[inset_0_-1px_0_0_var(--border)] md:hidden">
            {PLACES.map(({ href: to, label, Icon }) => (
              <Button
                key={to}
                variant="ghost"
                size="xs"
                aria-current={appOf(to) === appOf(path) ? "page" : undefined}
                onClick={() => router.push(to)}
                className={cn("shrink-0 gap-2 rounded-full px-2", appOf(to) === appOf(path) ? "bg-wash text-foreground" : "text-muted-foreground")}
              >
                <Icon />
                {label}
              </Button>
            ))}
          </nav>
        ) : null}
        {toolbar ? (
          <div className="flex min-h-13 shrink-0 flex-wrap items-center gap-2 px-4 py-2 shadow-[inset_0_-1px_0_0_var(--border)]">
            {frame.filter ? <Filter key={here?.href ?? path} value={search?.get(frame.filter) ?? ""} onSettle={(q) => router.replace(withParam(frame.filter!, q))} /> : null}
            <span className="flex-1" />
            {views ? (
              <div role="group" aria-label="Show" className="flex shrink-0 rounded-md bg-secondary p-1">
                {views.map(({ href: to, label }) => (
                  <Button
                    key={to}
                    variant="ghost"
                    size="xs"
                    aria-pressed={to === here?.href}
                    onClick={() => goTo(to)}
                    className={cn("px-2", to === here?.href ? "bg-background text-foreground shadow-card hover:bg-background" : "text-muted-foreground")}
                  >
                    {label}
                  </Button>
                ))}
              </div>
            ) : null}
            {sort && frame.sorts ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="sm" className="text-muted-foreground">
                    {sort.label}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuRadioGroup value={sort.value} onValueChange={(v) => router.replace(withParam("sort", v === frame.sorts![0]!.value ? "" : v))}>
                    {frame.sorts.map((s) => (
                      <DropdownMenuRadioItem key={s.value} value={s.value}>
                        {s.label}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
            {view ? (
              <div role="group" aria-label="View" className="flex rounded-md bg-secondary p-1">
                {(["grid", "list"] as const).map((v) => (
                  <Button
                    key={v}
                    variant="ghost"
                    size="xs"
                    aria-pressed={v === view}
                    onClick={() => router.replace(withParam("view", v === frame.view ? "" : v))}
                    className={cn("px-2", v === view ? "bg-background text-foreground shadow-card hover:bg-background" : "text-muted-foreground")}
                  >
                    {v === "grid" ? "Grid" : "List"}
                  </Button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
        <div data-os-view={view ?? undefined} className="min-h-0 flex-1 overflow-y-auto">
          {children}
        </div>
      </div>
    </div>
  );
}

/** The toolbar's filter: typed freely, written to the address once the typing settles. */
function Filter({ value, onSettle }: { value: string; onSettle: (q: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => {
    if (text === value) return;
    const timer = setTimeout(() => onSettle(text.trim()), QUIET_MS);
    return () => clearTimeout(timer);
  }, [text, value, onSettle]);
  return (
    <span className="relative">
      <Icons.Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-faint" aria-hidden />
      <Input aria-label="Filter" placeholder="Filter" value={text} onChange={(e) => setText(e.target.value)} className="h-8 w-60 pl-8" />
    </span>
  );
}
