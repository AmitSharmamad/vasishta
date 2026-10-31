"use client";

// The timeline: what you and the agent did, day by day, and what connects it,
// as a list and its detail (the way mail or a calendar's agenda reads):
//   · down the left, every day with something in it, newest first, grouped by
//     month: its date, its chats, and a 24-hour strip lit where things
//     happened. ↑ and ↓ walk it; the chosen day rides the address (?day=).
//     A search on top (or "/") narrows it to days whose chats or date match,
//     and hovering a day previews its latest chats;
//   · on the right, that day: a sticky header with its arrows, a bar per hour
//     (an hour with something in it jumps there), then its chats and the
//     memories written in it on one vertical line grouped by hour, each chat
//     saying in words what it did.
// Opening a chat or a memory unfolds its links under it (memories used and
// written, docs cited, chats carried on) with Open chat; each link jumps to
// that chat or memory on whatever day it is, and every day it reaches lights
// up in the list with a count. The links are what the server records: the
// memory log, memories written, the click log, and chats carried on. Times
// are the viewer's own. Motion reports a change and stills under reduced motion.
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import { Menu, copyItem, type MenuItem } from "@/components/app/menu";
import { copyLink } from "@/components/app/link-menu";
import { useOpenHref } from "@/components/os/open";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { ChatRow, Journey, JourneyMemory } from "@/lib/agent";
import { Icons, type IconType } from "@/lib/icons";
import { cn } from "@/lib/utils";

type Kind = "named" | "written" | "continued" | "mentioned" | "cited";
type Focus = { chat: string } | { memory: string } | null;
type Chat = ChatRow & { day: string; minute: number; time: string };
type Memory = JourneyMemory & { day: string; minute: number; time: string };
type End =
  | { chat: string; kind: Kind; n: number }
  | { memory: string; kind: Kind; n: number };

// ── time, in the viewer's zone ──────────────────────────────────────────────
const pad = (n: number) => String(n).padStart(2, "0");
const dayKey = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromKey = (k: string) => new Date(`${k}T12:00:00`);
/** The timeline opened on the day `when` falls on, in the viewer's zone. */
export const timelineHref = (when: Date) => `/journey?day=${dayKey(when)}`;
/** A chat's own page. */
const chatAt = (id: string) => `/chat/${encodeURIComponent(id)}`;
function shift(k: string, n: number): string {
  const d = fromKey(k);
  d.setDate(d.getDate() + n);
  return dayKey(d);
}
const said = (k: string, o: Intl.DateTimeFormatOptions) =>
  fromKey(k).toLocaleDateString("en-GB", o);
const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;
function placed(iso: string) {
  const d = new Date(iso);
  return {
    day: dayKey(d),
    minute: d.getHours() * 60 + d.getMinutes(),
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
}
const calm = () =>
  typeof window !== "undefined" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// ── the story, indexed ──────────────────────────────────────────────────────
function index(story: Journey) {
  const chats: Chat[] = story.chats
    .map((c) => ({ ...c, ...placed(c.started) }))
    .sort((a, b) => a.started.localeCompare(b.started));
  const chat = new Map(chats.map((c) => [c.id, c]));
  const memories: Memory[] = story.memories.map((m) => ({
    ...m,
    ...placed(m.created_at),
  }));
  const memory = new Map(memories.map((m) => [m.id, m]));
  const seen = story.seen.filter(
    (s) => chat.has(s.chat) && memory.has(s.memory),
  );
  const cited = story.cited
    .filter((c) => chat.has(c.chat))
    .map((c) => ({ ...c, doc: `${c.service} · ${c.key}` }));
  const links = story.links.filter(
    (l) => chat.has(l.source) && chat.has(l.target),
  );
  const onDay = new Map<string, Chat[]>();
  for (const c of chats) onDay.set(c.day, [...(onDay.get(c.day) ?? []), c]);
  const relied = (c: string) => seen.filter((s) => s.chat === c && s.used > 0);
  const unrelied = (c: string) =>
    seen.filter((s) => s.chat === c && s.shown > 0 && s.used === 0);
  const wrote = (c: string) => memories.filter((m) => m.written_in === c);
  const cites = (c: string) => cited.filter((x) => x.chat === c);
  const from = (c: string) => links.filter((l) => l.target === c);
  const into = (c: string) => links.filter((l) => l.source === c);
  /** Every link that touches a chat: the other end is a chat or a memory. */
  function ends(c: string): End[] {
    const out: End[] = [];
    for (const l of from(c)) out.push({ chat: l.source, kind: l.kind, n: 1 });
    for (const l of into(c)) out.push({ chat: l.target, kind: l.kind, n: 1 });
    for (const s of relied(c))
      out.push({ memory: s.memory, kind: "named", n: s.used });
    for (const m of wrote(c)) out.push({ memory: m.id, kind: "written", n: 1 });
    for (const x of cites(c))
      for (const y of cited)
        if (y.doc === x.doc && y.chat !== c)
          out.push({ chat: y.chat, kind: "cited", n: 1 });
    return out;
  }
  return {
    chats,
    chat,
    memories,
    memory,
    seen,
    cited,
    onDay,
    relied,
    unrelied,
    wrote,
    cites,
    from,
    into,
    ends,
  };
}
type Index = ReturnType<typeof index>;

/** The days a set of links reaches, with how many links land on each. */
function reachOf(ix: Index, ends: End[], self: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const e of ends) {
    const d =
      "chat" in e ? ix.chat.get(e.chat)?.day : ix.memory.get(e.memory)?.day;
    if (d && d !== self) out.set(d, (out.get(d) ?? 0) + 1);
  }
  return out;
}

export function JourneyTimeline({
  story,
  initialDay,
}: {
  story: Journey;
  initialDay?: string;
}) {
  const ix = useMemo(() => index(story), [story]);
  const [today] = useState(() => dayKey(new Date()));
  // Every day with something in it, newest first; today always leads.
  const days = useMemo(() => {
    const all = new Set<string>([
      today,
      ...ix.onDay.keys(),
      ...ix.memories.map((m) => m.day),
    ]);
    return [...all].sort().reverse();
  }, [ix, today]);
  // Opens on the day the URL names, else the latest day with chats, else today.
  const [day, setDay] = useState<string>(
    () => initialDay ?? ix.chats.at(-1)?.day ?? today,
  );
  const [focus, setFocus] = useState<Focus>(null);
  // The search over the list: a chat's name, or a date ("21 oct", "monday", "2026-10-21").
  const [query, setQuery] = useState("");
  // The list draws the latest few months; "Show earlier months" adds more. The
  // chosen day's month always shows, and a search looks across everything.
  const [months, setMonths] = useState(MONTH_STEP);
  const monthList = [...new Set(days.map((d) => d.slice(0, 7)))];
  const shownMonths = new Set([...monthList.slice(0, months), day.slice(0, 7)]);
  const shownDays = days.filter((d) => shownMonths.has(d.slice(0, 7)));
  const hiddenDays = days.length - shownDays.length;
  const q = query.trim().toLowerCase();
  const found = useMemo(() => {
    if (!q) return null;
    const out = new Map<string, number>();
    for (const d of days) {
      const names = (ix.onDay.get(d) ?? []).filter((c) =>
        (c.name || "Chat").toLowerCase().includes(q),
      ).length;
      const date =
        `${d} ${said(d, { weekday: "long", day: "numeric", month: "long", year: "numeric" })} ${said(d, { day: "numeric", month: "short" })}`.toLowerCase();
      if (names || date.includes(q)) out.set(d, names);
    }
    return out;
  }, [q, days, ix]);

  // The chosen day rides the address (no navigation), so a refresh or a link
  // lands on it and Back leaves the page as before.
  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set("day", day);
    window.history.replaceState(window.history.state, "", url);
  }, [day]);

  useEffect(() => {
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFocus(null);
    };
    addEventListener("keydown", close);
    return () => removeEventListener("keydown", close);
  }, []);

  const same = (a: Focus, b: Focus) => JSON.stringify(a) === JSON.stringify(b);
  /** Opening what is open closes it. */
  const pick = (f: Focus) => setFocus((now) => (same(now, f) ? null : f));
  const choose = (d: string) => {
    setDay(d);
    setFocus(null);
    // On a desk the day's column starts at its top (it remounts); a phone scrolls the page.
    if (!window.matchMedia("(min-width: 1024px)").matches) window.scrollTo({ top: 0, behavior: calm() ? "auto" : "smooth" });
  };
  /** Go to a chat or memory on its day, open it, and bring it into view. */
  const goTo = (f: NonNullable<Focus>) => {
    const at =
      "chat" in f ? ix.chat.get(f.chat)?.day : ix.memory.get(f.memory)?.day;
    if (!at) return;
    setDay(at);
    setFocus(f);
    const id = "chat" in f ? `chat-${f.chat}` : `memory-${f.memory}`;
    requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        document
          .getElementById(id)
          ?.scrollIntoView({
            block: "center",
            behavior: calm() ? "auto" : "smooth",
          }),
      ),
    );
  };

  // What is open reaches these days: they light up in the list with a count.
  let ends: End[] = [];
  let origin = day;
  if (focus && "chat" in focus) {
    origin = ix.chat.get(focus.chat)?.day ?? day;
    ends = ix.ends(focus.chat);
  } else if (focus && "memory" in focus) {
    const m = ix.memory.get(focus.memory);
    origin = m?.day ?? day;
    ends = ix.seen
      .filter((s) => s.memory === focus.memory && s.used > 0)
      .map((s) => ({ chat: s.chat, kind: "named" as Kind, n: s.used }));
    if (m?.written_in) ends.push({ chat: m.written_in, kind: "written", n: 1 });
  }
  const reach = reachOf(ix, ends, origin);
  // On a desk the two columns fill the window below the header and each scrolls
  // on its own; the page itself doesn't. A phone scrolls the page as usual.
  const [height, setHeight] = useState<number | null>(null);
  const fit = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const desk = window.matchMedia("(min-width: 1024px)");
    const size = () => setHeight(desk.matches ? Math.max(320, Math.floor(window.innerHeight - el.getBoundingClientRect().top - window.scrollY - 28)) : null);
    size();
    addEventListener("resize", size);
    desk.addEventListener("change", size);
    return () => {
      removeEventListener("resize", size);
      desk.removeEventListener("change", size);
    };
  }, []);
  const linkedChats = new Set(
    ends.flatMap((e) => ("chat" in e ? [e.chat] : [])),
  );
  const linkedMemories = new Set(
    ends.flatMap((e) => ("memory" in e ? [e.memory] : [])),
  );

  return (
    <div
      ref={fit}
      style={height ? { height } : undefined}
      className="grid items-start gap-8 lg:grid-cols-[300px_minmax(0,1fr)] lg:items-stretch lg:overflow-hidden"
    >
      <DayList
        ix={ix}
        days={found ? days.filter((d) => found.has(d)) : shownDays}
        hidden={found ? null : { days: hiddenDays, onMore: () => setMonths((n) => n + MONTH_STEP) }}
        day={day}
        today={today}
        reach={reach}
        query={query}
        found={found}
        onQuery={setQuery}
        onDay={choose}
      />
      <Day
        key={day}
        ix={ix}
        day={day}
        today={today}
        focus={focus}
        linkedChats={linkedChats}
        linkedMemories={linkedMemories}
        onDay={choose}
        onPick={pick}
        onGo={goTo}
        query={q}
      />
    </div>
  );
}

// ── the days, down the left ─────────────────────────────────────────────────
/** How strongly an hour shows on a day's strip, by how much happened in it. */
const heat = (n: number) =>
  n === 0
    ? "bg-border/70"
    : n === 1
      ? "bg-foreground/30"
      : n <= 3
        ? "bg-foreground/55"
        : "bg-foreground/85";

function perHour(ix: Index, day: string): number[] {
  const hours = Array.from({ length: 24 }, () => 0);
  for (const c of ix.onDay.get(day) ?? [])
    hours[Math.floor(c.minute / 60)]! += 1;
  for (const m of ix.memories)
    if (m.day === day) hours[Math.floor(m.minute / 60)]! += 1;
  return hours;
}

/** How many months the day list adds at a time. */
const MONTH_STEP = 3;

function DayList({
  ix,
  days,
  hidden,
  day,
  today,
  reach,
  query,
  found,
  onQuery,
  onDay,
}: {
  ix: Index;
  days: string[];
  /** Older days not drawn yet, and how to draw the next months; null while searching. */
  hidden: { days: number; onMore: () => void } | null;
  day: string;
  today: string;
  reach: Map<string, number>;
  query: string;
  found: Map<string, number> | null;
  onQuery: (q: string) => void;
  onDay: (d: string) => void;
}) {
  const open = useOpenHref();
  // "/" jumps to the search from anywhere on the page, as in most apps.
  useEffect(() => {
    const slash = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (
        e.key !== "/" ||
        e.metaKey ||
        e.ctrlKey ||
        t?.closest("input, textarea, [contenteditable=true]")
      )
        return;
      e.preventDefault();
      document.getElementById("days-search")?.focus();
    };
    addEventListener("keydown", slash);
    return () => removeEventListener("keydown", slash);
  }, []);
  // ↑ and ↓ walk the list, as in a mail or calendar list.
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const i = days.indexOf(day);
    const next =
      days[
        Math.min(
          days.length - 1,
          Math.max(0, i + (e.key === "ArrowDown" ? 1 : -1)),
        )
      ];
    if (!next) return;
    onDay(next);
    requestAnimationFrame(() =>
      document.getElementById(`day-${next}`)?.focus(),
    );
  };
  // The chosen day stays in view in the list (its own scroll, or the phone's row).
  // Scrolls the list itself, never the page, so it can't fight the page's own scroll.
  useEffect(() => {
    const el = document.getElementById(`day-${day}`);
    const list = el?.closest("nav");
    if (!el || !list) return;
    const behavior = calm() ? "auto" : "smooth";
    const box = el.getBoundingClientRect();
    const frame = list.getBoundingClientRect();
    if (list.scrollWidth > list.clientWidth) {
      list.scrollTo({
        left:
          list.scrollLeft +
          box.left -
          frame.left -
          (frame.width - box.width) / 2,
        behavior,
      });
    } else if (box.top < frame.top + 40 || box.bottom > frame.bottom) {
      list.scrollTo({
        top: list.scrollTop + box.top - frame.top - frame.height / 3,
        behavior,
      });
    }
  }, [day]);
  const months = new Map<string, string[]>();
  for (const d of days) {
    const m = d.slice(0, 7);
    months.set(m, [...(months.get(m) ?? []), d]);
  }
  let n = 0;

  return (
    <div className="grid min-w-0 gap-3 lg:h-full lg:min-h-0 lg:grid-rows-[auto_auto_minmax(0,1fr)] lg:content-start">
      <div role="search" className="relative flex items-center">
        <Icons.Search
          className="pointer-events-none absolute left-3 size-4 text-muted-foreground"
          aria-hidden
        />
        <Input
          id="days-search"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape" && query) {
              e.stopPropagation();
              onQuery("");
            }
            if (e.key === "ArrowDown" && days[0]) {
              e.preventDefault();
              document
                .getElementById(`day-${days.includes(day) ? day : days[0]}`)
                ?.focus();
            }
          }}
          placeholder="Find a chat or a date"
          aria-label="Find a chat or a date"
          aria-controls="days-list"
          autoComplete="off"
          spellCheck={false}
          className="pr-9 pl-9"
        />
        {query ? (
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="Clear search"
            onClick={() => onQuery("")}
            className="absolute right-1.5 text-muted-foreground"
          >
            <Icons.Close />
          </Button>
        ) : (
          <Kbd className="pointer-events-none absolute right-2.5 text-xs max-lg:hidden">
            /
          </Kbd>
        )}
      </div>
      {found ? (
        <p className="px-1 text-xs text-muted-foreground" aria-live="polite">
          {days.length
            ? `${plural(days.length, "day", "days")} found`
            : `No chats or dates match “${query.trim()}”`}
        </p>
      ) : null}
      <nav
        id="days-list"
        aria-label="Days"
        onKeyDown={onKey}
        className="scroll-quiet relative -mx-2 flex gap-1 overflow-x-auto px-2 pb-2 lg:mx-0 lg:block lg:min-h-0 lg:overflow-x-visible lg:overflow-y-auto lg:px-0 lg:pb-8"
      >
        {[...months].map(([month, list]) => (
          <section
            key={month}
            aria-label={said(`${month}-15`, { month: "long", year: "numeric" })}
            className="contents lg:block"
          >
            <h2 className="sticky top-0 z-[1] hidden bg-background px-3 pt-4 pb-2 text-xs font-medium text-faint first:pt-0 lg:block">
              {said(`${month}-15`, { month: "long", year: "numeric" })}
            </h2>
            <ul className="contents lg:grid lg:gap-0.5">
              {list.map((d) => {
                const chats = ix.onDay.get(d)?.length ?? 0;
                const wrote = ix.memories.filter((m) => m.day === d).length;
                const on = d === day;
                const links = reach.get(d);
                const hits = found?.get(d) ?? 0;
                const latest = (ix.onDay.get(d) ?? []).slice(-3).reverse();
                const i = n++;
                return (
                  <li
                    key={d}
                    className="rise shrink-0"
                    style={{ animationDelay: `${Math.min(i * 20, 300)}ms` }}
                  >
                    <Tooltip delayDuration={450}>
                      <Menu
                        label={said(d, { weekday: "long", day: "numeric", month: "long" })}
                        items={[
                          { label: "Open", primary: true, onSelect: () => onDay(d) },
                          { label: "Open in new window", onSelect: () => open(timelineHref(fromKey(d)), true) },
                          "rule",
                          copyLink("Copy link to this day", timelineHref(fromKey(d))),
                        ]}
                      >
                        <TooltipTrigger asChild>
                          <Button
                            id={`day-${d}`}
                            variant="ghost"
                            aria-current={on ? "date" : undefined}
                            onClick={() => onDay(d)}
                            className={cn(
                              "grid h-auto w-48 grid-cols-[36px_minmax(0,1fr)] items-center gap-3 rounded-lg px-3 py-2.5 text-left font-normal whitespace-normal transition-colors lg:w-full",
                              on ? "bg-wash" : "hover:bg-wash/60",
                            )}
                          >
                            <span className="grid justify-items-center leading-none">
                              <span
                                className={cn(
                                  "text-lg tabular-nums",
                                  on
                                    ? "font-semibold text-foreground"
                                    : "font-medium text-muted-foreground",
                                )}
                              >
                                {Number(d.slice(8))}
                              </span>
                              <span className="mt-1 text-xs text-faint">
                                {said(d, { weekday: "short" })}
                              </span>
                            </span>
                            <span className="grid min-w-0 gap-1.5">
                              <span className="flex items-center justify-between gap-2">
                                <span
                                  className={cn(
                                    "truncate text-sm",
                                    on
                                      ? "font-medium text-foreground"
                                      : "text-foreground",
                                    // On a phone's narrow chip the date block already says the weekday.
                                    d !== today && d !== shift(today, -1) && "max-sm:hidden",
                                  )}
                                >
                                  {d === today
                                    ? "Today"
                                    : d === shift(today, -1)
                                      ? "Yesterday"
                                      : said(d, { weekday: "long" })}
                                </span>
                                {links ? (
                                  <span className="settle shrink-0 rounded-full bg-foreground/15 px-1.5 text-xs text-foreground tabular-nums">
                                    {plural(links, "link", "links")}
                                  </span>
                                ) : hits ? (
                                  <span className="settle shrink-0 rounded-full bg-foreground/15 px-1.5 text-xs text-foreground tabular-nums">
                                    {plural(hits, "match", "matches")}
                                  </span>
                                ) : (
                                  <span className="shrink-0 text-xs text-faint tabular-nums">
                                    {chats
                                      ? plural(chats, "chat", "chats")
                                      : wrote
                                        ? ""
                                        : "Quiet"}
                                  </span>
                                )}
                              </span>
                              {/* The day's 24 hours, each lit by how much happened in it. */}
                              <span className="flex h-1.5 gap-px" aria-hidden>
                                {perHour(ix, d).map((count, h) => (
                                  <span
                                    key={h}
                                    className={cn(
                                      "flex-1 rounded-xs",
                                      heat(count),
                                    )}
                                  />
                                ))}
                              </span>
                              <span className="sr-only">
                                {plural(chats, "chat", "chats")}
                                {wrote
                                  ? `, ${plural(wrote, "memory", "memories")} written`
                                  : ""}
                                {links
                                  ? `, ${plural(links, "link", "links")} to what is open`
                                  : ""}
                                {hits
                                  ? `, ${plural(hits, "chat", "chats")} matching the search`
                                  : ""}
                              </span>
                            </span>
                          </Button>
                        </TooltipTrigger>
                      </Menu>
                      {/* A glance at the day before opening it: its latest chats. */}
                      {latest.length ? (
                        <TooltipContent
                          side="right"
                          align="start"
                          // One column that can't grow past the card, so a long name
                          // (a URL, a path) truncates instead of breaking out.
                          className="grid w-72 max-w-72 grid-cols-[minmax(0,1fr)] gap-1.5 overflow-hidden py-2.5 text-left"
                        >
                          <span className="text-xs text-muted-foreground">
                            {said(d, {
                              weekday: "long",
                              day: "numeric",
                              month: "long",
                            })}{" "}
                            · latest chats
                          </span>
                          {latest.map((c) => (
                            <span key={c.id} className="flex min-w-0 gap-2">
                              <span className="shrink-0 text-xs text-faint tabular-nums">
                                {c.time}
                              </span>
                              <span className="min-w-0 flex-1 truncate text-ui text-foreground">
                                {c.name || "Chat"}
                              </span>
                            </span>
                          ))}
                          {chats > 3 ? (
                            <span className="text-xs text-faint">
                              and {plural(chats - 3, "more chat", "more chats")}
                            </span>
                          ) : null}
                        </TooltipContent>
                      ) : null}
                    </Tooltip>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {/* The end of what is drawn: the next months, on request. */}
        {hidden && hidden.days > 0 ? (
          <div className="shrink-0 lg:px-1 lg:pt-3">
            <Button
              variant="ghost"
              onClick={hidden.onMore}
              className="h-auto w-48 justify-start gap-2 rounded-lg px-3 py-2.5 text-left font-normal text-muted-foreground hover:text-foreground lg:w-full"
            >
              <Icons.ChevronDown className="size-4 shrink-0" aria-hidden />
              <span className="min-w-0">
                <span className="block text-sm">Show earlier months</span>
                <span className="block text-xs text-faint">{plural(hidden.days, "more day", "more days")}</span>
              </span>
            </Button>
          </div>
        ) : null}
      </nav>
    </div>
  );
}

// ── the chosen day, on the right ────────────────────────────────────────────
type Entry = { at: number; chat?: Chat; memory?: Memory };

/** A chat's name with the search's words marked. */
function Marked({ text, query }: { text: string; query: string }) {
  if (!query) return <>{text}</>;
  const at = text.toLowerCase().indexOf(query);
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <mark className="rounded-xs bg-foreground/20 px-0.5 text-foreground">
        {text.slice(at, at + query.length)}
      </mark>
      {text.slice(at + query.length)}
    </>
  );
}

function Day({
  ix,
  day,
  today,
  focus,
  linkedChats,
  linkedMemories,
  onDay,
  onPick,
  onGo,
  query,
}: {
  ix: Index;
  day: string;
  today: string;
  focus: Focus;
  query: string;
  linkedChats: Set<string>;
  linkedMemories: Set<string>;
  onDay: (d: string) => void;
  onPick: (f: Focus) => void;
  onGo: (f: NonNullable<Focus>) => void;
}) {
  const open = useOpenHref();
  const chats = ix.onDay.get(day) ?? [];
  const dayLink = copyLink("Copy link to this day", timelineHref(fromKey(day)));
  const wrote = ix.memories.filter((m) => m.day === day);
  const entries: Entry[] = [
    ...chats.map((c) => ({ at: c.minute, chat: c })),
    ...wrote.map((m) => ({ at: m.minute, memory: m })),
  ].sort((a, b) => a.at - b.at);
  const hours = new Map<number, Entry[]>();
  for (const e of entries)
    hours.set(Math.floor(e.at / 60), [
      ...(hours.get(Math.floor(e.at / 60)) ?? []),
      e,
    ]);
  const counts = perHour(ix, day);
  useEffect(() => {
    if (!query) return;
    document
      .querySelector("#day-entries mark")
      ?.closest("li")
      ?.scrollIntoView({
        block: "center",
        behavior: calm() ? "auto" : "smooth",
      });
    // only when the day opens, not on every keystroke
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day]);
  const most = Math.max(1, ...counts);
  const toHour = (h: number) =>
    document
      .getElementById(`hour-${h}`)
      ?.scrollIntoView({
        block: "start",
        behavior: calm() ? "auto" : "smooth",
      });
  let n = 0;

  return (
    <section aria-labelledby="day-title" className="page-enter scroll-quiet min-w-0 lg:h-full lg:overflow-y-auto lg:pr-3">
      {/* Stays under the page header while the day scrolls, with its arrows. */}
      <div className="sticky top-15 z-10 -mx-2 bg-background px-2 pt-1 pb-4 lg:top-0">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="day-title"
              className="text-lg font-semibold text-foreground"
            >
              {said(day, { weekday: "long", day: "numeric", month: "long" })}
            </h2>
            <p className="text-ui text-muted-foreground">
              {chats.length
                ? `${plural(chats.length, "chat", "chats")}, ${chats[0]!.time} to ${chats.at(-1)!.time}${wrote.length ? ` · ${plural(wrote.length, "memory", "memories")} written` : ""}`
                : "Nothing happened on this day"}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Previous day"
              onClick={() => onDay(shift(day, -1))}
            >
              <Icons.ChevronLeft aria-hidden />
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Next day"
              disabled={day >= today}
              onClick={() => onDay(shift(day, 1))}
            >
              <Icons.ChevronRight aria-hidden />
            </Button>
            {day !== today ? (
              <Button size="sm" variant="ghost" onClick={() => onDay(today)}>
                Today
              </Button>
            ) : null}
          </div>
        </div>

        {/* The day at a glance: a bar per hour; an hour with something in it jumps there. */}
        {entries.length ? (
          <div className="mt-4" aria-label="Activity by hour" role="group">
            <div className="flex h-10 items-end gap-0.5">
              {counts.map((c, h) => {
                const bar = (
                  <span
                    className={cn(
                      "bar-grow block w-full rounded-t-sm transition-colors",
                      c ? "bg-foreground/35 group-hover/hour:bg-foreground/70" : "bg-border/70",
                    )}
                    style={{
                      height: c ? Math.max(4, Math.round((c / most) * 40)) : 2,
                      animationDelay: `${h * 12}ms`,
                    }}
                  />
                );
                return (
                  <span key={h} className="flex h-full min-w-0 flex-1">
                    {/* On a desk an hour with something in it jumps there; on a
                        phone the bars are a picture only (13px is too small to tap). */}
                    <Button
                      variant="ghost"
                      disabled={!c}
                      onClick={() => toHour(h)}
                      aria-label={`${pad(h)}:00, ${plural(c, "item", "items")}`}
                      title={c ? `${pad(h)}:00 · ${plural(c, "item", "items")}` : undefined}
                      className="group/hour flex h-full min-w-0 flex-1 items-end rounded-sm p-0 hover:bg-transparent disabled:opacity-100 max-sm:hidden"
                    >
                      {bar}
                    </Button>
                    <span aria-hidden className="flex h-full min-w-0 flex-1 items-end sm:hidden">
                      {bar}
                    </span>
                  </span>
                );
              })}
            </div>
            <div
              className="mt-1 flex justify-between text-xs text-faint tabular-nums"
              aria-hidden
            >
              <span>00:00</span>
              <span>06:00</span>
              <span>12:00</span>
              <span>18:00</span>
              <span>24:00</span>
            </div>
          </div>
        ) : null}
      </div>

      {entries.length === 0 ? (
        <p className="mt-2 rounded-lg border border-dashed border-border px-4 py-10 text-center text-ui text-muted-foreground">
          No chats or memories on this day.
        </p>
      ) : (
        <ol
          id="day-entries"
          className="mt-2 grid gap-6"
          aria-label={`Chats on ${said(day, { weekday: "long", day: "numeric", month: "long" })}`}
        >
          {[...hours].map(([h, list]) => (
            <li
              key={h}
              id={`hour-${h}`}
              className="grid scroll-mt-48 grid-cols-[48px_minmax(0,1fr)] gap-x-4 max-sm:grid-cols-[minmax(0,1fr)]"
            >
              <span className="pt-2 text-xs text-faint tabular-nums max-sm:hidden">
                {pad(h)}:00
              </span>
              <ul className="relative grid gap-0.5 border-l border-border pl-4">
                {list.map((e) => {
                  const i = n++;
                  const delay = {
                    animationDelay: `${Math.min(i * 18, 360)}ms`,
                  };
                  if (e.memory) {
                    const m = e.memory;
                    const on =
                      !!focus && "memory" in focus && focus.memory === m.id;
                    return (
                      <li
                        key={m.id}
                        id={`memory-${m.id}`}
                        className="rise relative scroll-mt-48"
                        style={delay}
                      >
                        <Dot on={on} linked={linkedMemories.has(m.id)} memory />
                        <Row
                          on={on}
                          linked={linkedMemories.has(m.id)}
                          onClick={() => onPick({ memory: m.id })}
                          menu={[
                            { label: on ? "Hide links" : "Show links", primary: true, onSelect: () => onPick({ memory: m.id }) },
                            "rule",
                            copyItem("Copy text", m.body),
                            dayLink,
                          ]}
                        >
                          <time className="text-xs text-faint tabular-nums">
                            {m.time}
                          </time>
                          <span className="min-w-0">
                            <span className="flex items-center gap-1.5 text-ui text-muted-foreground">
                              {m.kind === "procedure" ? (
                                <Icons.Procedure
                                  className="size-3.5"
                                  aria-hidden
                                />
                              ) : (
                                <Icons.Memory
                                  className="size-3.5"
                                  aria-hidden
                                />
                              )}
                              Wrote a {m.kind}
                            </span>
                            <span
                              className={cn(
                                "text-sm text-foreground",
                                on ? "" : "line-clamp-2",
                              )}
                            >
                              {m.body}
                            </span>
                          </span>
                        </Row>
                        {on ? (
                          <MemoryLinks ix={ix} memory={m} onGo={onGo} />
                        ) : null}
                      </li>
                    );
                  }
                  const c = e.chat!;
                  const on = !!focus && "chat" in focus && focus.chat === c.id;
                  return (
                    <li
                      key={c.id}
                      id={`chat-${c.id}`}
                      className="rise relative scroll-mt-48"
                      style={delay}
                    >
                      <Dot on={on} linked={linkedChats.has(c.id)} />
                      <Row
                        on={on}
                        linked={linkedChats.has(c.id)}
                        onClick={() => onPick({ chat: c.id })}
                        menu={[
                          { label: on ? "Hide links" : "Show links", primary: true, onSelect: () => onPick({ chat: c.id }) },
                          { label: "Open chat", onSelect: () => open(chatAt(c.id)) },
                          { label: "Open chat in new window", onSelect: () => open(chatAt(c.id), true) },
                          "rule",
                          dayLink,
                        ]}
                      >
                        <time className="text-xs text-faint tabular-nums">
                          {c.time}
                        </time>
                        <span className="min-w-0">
                          <span
                            className={cn(
                              "block text-sm text-foreground",
                              on ? "" : "truncate",
                            )}
                          >
                            <Marked text={c.name || "Chat"} query={query} />
                          </span>
                          <Did ix={ix} chat={c} />
                        </span>
                      </Row>
                      {on ? <ChatLinks ix={ix} chat={c} onGo={onGo} /> : null}
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/** A point on the day's line: filled when open or linked to what is. */
function Dot({
  on,
  linked,
  memory,
}: {
  on: boolean;
  linked: boolean;
  memory?: boolean;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "absolute top-3.5 -left-[21px] size-2 rounded-full border transition-[background-color,border-color,box-shadow] duration-200",
        memory ? "rounded-sm" : "",
        on
          ? "border-foreground bg-foreground ring-4 ring-foreground/15"
          : linked
            ? "border-foreground bg-foreground/60"
            : "border-line bg-background",
      )}
    />
  );
}

function Row({
  on,
  linked,
  onClick,
  menu,
  children,
}: {
  on: boolean;
  linked: boolean;
  onClick: () => void;
  /** Its right-click menu: the click's own Show links first. */
  menu: MenuItem[];
  children: React.ReactNode;
}) {
  return (
    <Menu items={menu}>
      <Button
        variant="ghost"
        aria-expanded={on}
        onClick={onClick}
        className={cn(
          "grid h-auto w-full grid-cols-[40px_minmax(0,1fr)] items-start gap-3 rounded-md px-2 py-2 text-left font-normal whitespace-normal",
          on ? "rounded-b-none bg-wash" : linked ? "bg-wash/50" : "",
        )}
      >
        {children}
      </Button>
    </Menu>
  );
}

/** What a chat did, in words, so the row needs no legend. */
function Did({ ix, chat }: { ix: Index; chat: Chat }) {
  const used = ix.relied(chat.id).length;
  const wrote = ix.wrote(chat.id).length;
  const docs = new Set(ix.cites(chat.id).map((x) => x.doc)).size;
  const carried = ix.from(chat.id).some((l) => l.kind === "continued");
  const parts = [
    carried ? "Continued a chat" : null,
    used ? `Used ${plural(used, "memory", "memories")}` : null,
    wrote ? `Wrote ${plural(wrote, "memory", "memories")}` : null,
    docs ? `Cited ${plural(docs, "doc", "docs")}` : null,
  ].filter(Boolean);
  return parts.length ? (
    <span className="block truncate text-ui text-muted-foreground">
      {parts.join(" · ")}
    </span>
  ) : null;
}

// ── an open row's links, unfolded under it ──────────────────────────────────
const when = (x: { day: string; time: string }) =>
  `${said(x.day, { weekday: "short", day: "numeric", month: "short" })}, ${x.time}`;

function Unfolded({ children }: { children: React.ReactNode }) {
  return (
    <div className="unfold grid gap-5 rounded-b-md bg-wash px-2 pt-1 pb-4 pl-15">
      {children}
    </div>
  );
}

function ChatLinks({
  ix,
  chat: c,
  onGo,
}: {
  ix: Index;
  chat: Chat;
  onGo: (f: NonNullable<Focus>) => void;
}) {
  const unrelied = ix.unrelied(c.id).length;
  const none =
    !ix.from(c.id).length &&
    !ix.into(c.id).length &&
    !ix.relied(c.id).length &&
    !ix.wrote(c.id).length &&
    !ix.cites(c.id).length;
  return (
    <Unfolded>
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild size="sm">
          <Link href={chatAt(c.id)}>Open chat</Link>
        </Button>
        {none ? (
          <span className="text-ui text-muted-foreground">
            Nothing links to this chat yet.
          </span>
        ) : null}
      </div>
      <Group title="Linked chats">
        {[
          ...ix
            .from(c.id)
            .map((l) => ({
              other: l.source,
              how: l.kind === "continued" ? "Continued from" : "Mentioned",
            })),
          ...ix
            .into(c.id)
            .map((l) => ({
              other: l.target,
              how: l.kind === "continued" ? "Continued in" : "Mentioned by",
            })),
        ].map(({ other, how }) => {
          const o = ix.chat.get(other);
          return o ? (
            <Ref
              key={`${how}-${other}`}
              icon={Icons.Chat}
              title={o.name || "Chat"}
              small={`${how} · ${when(o)}`}
              onClick={() => onGo({ chat: other })}
            />
          ) : null;
        })}
      </Group>
      <Group title="Memories it used">
        {ix.relied(c.id).map((s) => {
          const m = ix.memory.get(s.memory);
          return m ? (
            <Ref
              key={s.memory}
              icon={m.kind === "procedure" ? Icons.Procedure : Icons.Memory}
              title={m.body}
              small={`Written ${when(m)}`}
              n={`×${s.used}`}
              onClick={() => onGo({ memory: m.id })}
            />
          ) : null;
        })}
      </Group>
      <Group title="Memories it wrote">
        {ix.wrote(c.id).map((m) => (
          <Ref
            key={m.id}
            icon={m.kind === "procedure" ? Icons.Procedure : Icons.Memory}
            title={m.body}
            small={`A ${m.kind} · ${m.time}`}
            onClick={() => onGo({ memory: m.id })}
          />
        ))}
      </Group>
      <Group title="Docs it cited">
        {ix.cites(c.id).map((x) => {
          const others = ix.cited.filter(
            (y) => y.doc === x.doc && y.chat !== c.id,
          );
          return (
            <Ref
              key={x.doc}
              icon={Icons.Docs}
              title={x.doc}
              small={
                others.length
                  ? `Also cited in ${plural(others.length, "other chat", "other chats")}`
                  : "Only cited here"
              }
              onClick={() => others[0] && onGo({ chat: others[0].chat })}
            />
          );
        })}
      </Group>
      {unrelied ? (
        <p className="text-xs text-faint">
          {plural(unrelied, "other memory was", "other memories were")} shown
          here but not used.
        </p>
      ) : null}
    </Unfolded>
  );
}

function MemoryLinks({
  ix,
  memory: m,
  onGo,
}: {
  ix: Index;
  memory: Memory;
  onGo: (f: NonNullable<Focus>) => void;
}) {
  const all = ix.seen.filter((s) => s.memory === m.id);
  const origin = m.written_in ? ix.chat.get(m.written_in) : undefined;
  const shown = all.reduce((n, s) => n + s.shown, 0);
  const used = all.reduce((n, s) => n + s.used, 0);
  return (
    <Unfolded>
      <p className="text-xs text-faint">
        Shown {shown} times · used {used}
      </p>
      <Group title="Written in">
        {origin
          ? [
              <Ref
                key={origin.id}
                icon={Icons.Chat}
                title={origin.name || "Chat"}
                small={when(origin)}
                onClick={() => onGo({ chat: origin.id })}
              />,
            ]
          : []}
      </Group>
      <Group title="Chats that used it">
        {all
          .filter((s) => s.used > 0)
          .map((s) => ix.chat.get(s.chat))
          .filter((o): o is Chat => !!o)
          .sort((a, b) => a.started.localeCompare(b.started))
          .map((o) => (
            <Ref
              key={o.id}
              icon={Icons.Chat}
              title={o.name || "Chat"}
              small={when(o)}
              n={`×${all.find((s) => s.chat === o.id)?.used ?? 0}`}
              onClick={() => onGo({ chat: o.id })}
            />
          ))}
      </Group>
      {used === 0 ? (
        <p className="text-ui text-muted-foreground">
          No chat has used it yet.
        </p>
      ) : null}
    </Unfolded>
  );
}

/** A titled list of links; empty, it is left out. */
function Group({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode[];
}) {
  const items = children.filter(Boolean);
  if (!items.length) return null;
  return (
    <div className="grid min-w-0 content-start gap-1.5">
      <h4 className="text-ui font-medium text-muted-foreground">
        {title}
        <span className="ml-1.5 text-faint tabular-nums">{items.length}</span>
      </h4>
      <ul className="grid gap-0.5">{items}</ul>
    </div>
  );
}

function Ref({
  icon: Icon,
  title,
  small,
  n,
  onClick,
}: {
  icon: IconType;
  title: string;
  small?: string;
  n?: string;
  onClick: () => void;
}) {
  return (
    <li>
      <Button
        variant="ghost"
        className="-mx-1.5 grid h-auto w-[calc(100%+12px)] grid-cols-[16px_1fr_auto] items-start gap-2 px-1.5 py-1.5 text-left font-normal whitespace-normal hover:bg-background/60"
        onClick={onClick}
      >
        <Icon className="mt-0.5 size-3.5 text-muted-foreground" aria-hidden />
        <span className="min-w-0">
          <span
            className="line-clamp-2 text-foreground [overflow-wrap:anywhere]"
            title={title}
          >
            {title}
          </span>
          {small ? (
            <span className="block text-xs text-faint">{small}</span>
          ) : null}
        </span>
        <span className="text-xs text-faint tabular-nums">{n}</span>
      </Button>
    </li>
  );
}
