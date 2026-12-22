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
import { Icons } from "@/lib/icons";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { SEGMENTED, segment } from "@/components/app/segmented";
import { SearchField } from "@/components/app/search-field";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Menu, copyItem } from "@/components/app/menu";
import { FRAMES, PLACES, atPlace, type Frame, type View } from "./apps";
import { appOf } from "./links";
import { linkTo, useOpenHref } from "./open";

/** Settle this long after the last keystroke before the filter moves the address. */
const QUIET_MS = 250;

/** The two views a list has, each by its glyph. */
const VIEWS = [
  { value: "grid", label: "Grid", Icon: Icons.ViewGrid },
  { value: "list", label: "List", Icon: Icons.ViewList },
] as const;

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
  // The most specific place the window is at: the one with the longest address.
  const here = frame.places
    ?.filter((p) => atPlace(href, p.href) || path.startsWith(`${new URL(p.href, "http://desktop").pathname}/`))
    .sort((a, b) => b.href.length - a.href.length)[0];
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
        <nav aria-label="Places" data-places="sidebar" className="flex w-56 shrink-0 flex-col gap-1 overflow-y-auto bg-card p-2 shadow-[1px_0_0_0_var(--border)] max-md:hidden">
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
          <nav aria-label="Places" data-places="sidebar" className="flex shrink-0 gap-1 overflow-x-auto px-3 py-2 shadow-[inset_0_-1px_0_0_var(--border)] md:hidden">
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
              <div role="group" aria-label="Show" className={SEGMENTED}>
                {views.map(({ href: to, label }) => (
                  <Button
                    key={to}
                    variant="ghost"
                    size="xs"
                    aria-pressed={to === here?.href}
                    onClick={() => goTo(to)}
                    className={segment(to === here?.href)}
                  >
                    {label}
                  </Button>
                ))}
              </div>
            ) : null}
            {sort && frame.sorts ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon-sm" aria-label={`Sort: ${sort.label}`} title={`Sort: ${sort.label}`} className="tap text-muted-foreground">
                    <Icons.Sort />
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
              <div role="group" aria-label="View" className={SEGMENTED}>
                {VIEWS.map(({ value, label, Icon }) => (
                  <Button
                    key={value}
                    variant="ghost"
                    size="xs"
                    aria-label={label}
                    title={label}
                    aria-pressed={value === view}
                    onClick={() => router.replace(withParam("view", value === frame.view ? "" : value))}
                    className={segment(value === view)}
                  >
                    <Icon />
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

/** The filter at rest: its glyph alone, until it is clicked or holds a word. */
const AT_REST =
  "not-focus:placeholder-shown:w-8 not-focus:placeholder-shown:cursor-pointer not-focus:placeholder-shown:border-transparent not-focus:placeholder-shown:bg-transparent not-focus:placeholder-shown:shadow-none not-focus:placeholder:text-transparent";

/** The toolbar's filter: typed freely, written to the address once the typing settles. */
function Filter({ value, onSettle }: { value: string; onSettle: (q: string) => void }) {
  const [text, setText] = useState(value);
  const [settled, setSettled] = useState(value);
  // The address changed from outside the box, as a link or a place that clears the filter does.
  if (value !== settled) {
    setSettled(value);
    if (value !== text.trim()) setText(value);
  }
  useEffect(() => {
    if (text.trim() === value) return;
    const timer = setTimeout(() => onSettle(text.trim()), QUIET_MS);
    return () => clearTimeout(timer);
  }, [text, value, onSettle]);
  return (
    <SearchField aria-label="Filter" title="Filter" placeholder="Filter" value={text} onChange={(e) => setText(e.target.value)} className={cn("w-60 transition-[width] motion-reduce:transition-none", AT_REST)} />
  );
}
