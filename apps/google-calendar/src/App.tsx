"use client";

// Google Calendar, the google-calendar package's app (apps/build.ts bundles it),
// laid out as Google's own: your calendars and a small month down the left, and
// the day, week or month on the right (`?view=` and `?day=` in the window's
// address), or what a search found (`?q=`). An event opens its card beside it;
// a click on an empty time, or Create, opens the form, and a drag moves an event.
// Every read and every change is one call of the desktop's fetch (google.ts), so
// the app never holds a token; a Calendar that is not connected yet says so and
// opens it in Services. Which calendars are ticked is the window's own, and
// starts as Google has them.
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Icons } from "@/lib/icons";
import { Mark } from "@/lib/marks";
import { cn } from "@/lib/utils";
import { Working } from "@/components/motion";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Ask, type Choice, type Question } from "./ask";
import { Card } from "./card";
import { blank, drafted, ink, keyOf, nameOf, placed, tint, writable, type Draft, type Item } from "./event";
import { Form } from "./form";
import { SERVICE, calendars as listed, event as read, events, type Answer, type Calendar, type Event } from "./google";
import { LOOK } from "./look";
import { changed, dropped, made, removed, replied, seriesOf, type Done } from "./save";
import { add, clock, date, dayOf, days, minutesOf, monday, monthOf, said } from "./time";
import { Hits, Hours, Month, weeks, type Acts } from "./view";

type Mode = "day" | "week" | "month";
const MODES: [Mode, string][] = [["day", "Day"], ["week", "Week"], ["month", "Month"]];
/** How often the shown days are read again, so a change made elsewhere shows up. */
const POLL_MS = 60_000;
/** How long the typing rests before a search is made. */
const TYPING_MS = 350;
/** How far back and ahead a search looks, in days. */
const SEARCH_DAYS = 365;
/** A Meet link is made after its event: how often it is looked for, and how many times. */
const LINK = { ms: 2_000, times: 8 };
const TOAST_MS = 8_000;
const NARROW = 600;

type Opened = { item: Item; at: DOMRect };
type Editing = { item: Item | null; series: Item | null; was: Draft | null; start: Draft };
type Toast = { said: string; undo?: () => Promise<Answer<unknown>> };

/** The window's clock, by the minute: the line across today, and which day today is. */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(() => window.innerWidth <= NARROW);
  useEffect(() => {
    const size = () => setNarrow(window.innerWidth <= NARROW);
    window.addEventListener("resize", size);
    return () => window.removeEventListener("resize", size);
  }, []);
  return narrow;
}

function Search({ value, onChange }: { value: string; onChange: (q: string) => void }) {
  return (
    <div className="gc-search">
      <Icons.Search />
      <Input type="search" aria-label="Search events" placeholder="Search events" autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

/** The small month: a click goes to the day. */
function Mini({ at, today, go }: { at: string; today: string; go: (day: string) => void }) {
  const [month, setMonth] = useState(monthOf(at));
  const [seen, setSeen] = useState(at);
  // The view moved to another day: its month is shown.
  if (seen !== at) {
    setSeen(at);
    setMonth(monthOf(at));
  }
  return (
    <section className="gc-mini" aria-label="Choose a day">
      <header>
        <h2>{said(month, { month: "long", year: "numeric" })}</h2>
        <Button variant="ghost" className="gc-icon" aria-label="Previous month" onClick={() => setMonth(monthOf(month, -1))}>
          <Icons.ChevronLeft />
        </Button>
        <Button variant="ghost" className="gc-icon" aria-label="Next month" onClick={() => setMonth(monthOf(month, 1))}>
          <Icons.ChevronRight />
        </Button>
      </header>
      <div className="gc-days">
        {days(monday(month), 7).map((day) => (
          <span key={day}>{said(day, { weekday: "narrow" })}</span>
        ))}
        {days(monday(month), 42).map((day) => (
          <Button
            key={day}
            variant="ghost"
            className={cn(day === today ? "now" : day === at ? "on" : day.slice(0, 7) !== month.slice(0, 7) && "off")}
            aria-label={said(day, { day: "numeric", month: "long", year: "numeric" })}
            aria-current={day === at ? "date" : undefined}
            onClick={() => go(day)}
          >
            {Number(day.slice(8))}
          </Button>
        ))}
      </div>
    </section>
  );
}

function Ticks({ title, all, shown, toggle }: { title: string; all: Calendar[]; shown: Set<string>; toggle: (id: string) => void }) {
  if (!all.length) return null;
  return (
    <section aria-label={title}>
      <h3>{title}</h3>
      {all.map((c) => (
        <label key={c.id} className="gc-cal" title={nameOf(c)} style={{ "--c": tint(c), "--k": ink(tint(c)) } as CSSProperties}>
          <Checkbox checked={shown.has(c.id)} onCheckedChange={() => toggle(c.id)} />
          <span>{nameOf(c)}</span>
        </label>
      ))}
    </section>
  );
}

export function CalendarApp() {
  const [calendars, setCalendars] = useState<Calendar[] | null>(null);
  const [trouble, setTrouble] = useState<{ connect: boolean; message: string } | null>(null);
  const router = useRouter();

  const load = useCallback(async () => {
    const got = await listed();
    if (!got.ok) return setTrouble(got);
    setTrouble(null);
    setCalendars([...got.data].sort((a, b) => Number(!!b.primary) - Number(!!a.primary) || nameOf(a).localeCompare(nameOf(b))));
  }, []);
  useEffect(() => {
    const first = setTimeout(load);
    return () => clearTimeout(first);
  }, [load]);

  return (
    <>
      <style>{LOOK}</style>
      {trouble ? (
        <div className="gc-stop">
          <Mark slug={SERVICE} />
          <h1>{trouble.connect ? "Google Calendar isn’t connected yet" : "Couldn’t reach Google Calendar"}</h1>
          <p>{trouble.message}</p>
          {trouble.connect ? <Button className="gc-btn" onClick={() => router.push(`/applications?open=${SERVICE}`)}>Connect Google Calendar</Button> : null}
          <Button variant="ghost" className="gc-btn" onClick={() => void load()}>
            Try again
          </Button>
        </div>
      ) : calendars ? (
        <Desk calendars={calendars} />
      ) : (
        <div className="gc-stop">
          <Working label="Loading your calendars" />
        </div>
      )}
    </>
  );
}

function Desk({ calendars }: { calendars: Calendar[] }) {
  const router = useRouter();
  const search = useSearchParams();
  const now = useNow();
  const narrow = useNarrow();
  const today = dayOf(now);
  const mode = MODES.find(([name]) => name === search?.get("view"))?.[0] ?? (narrow ? "day" : "week");
  const at = search?.get("day") ?? today;
  const q = search?.get("q") ?? "";
  const sought = q.trim();

  const [shown, setShown] = useState(() => new Set(calendars.filter((c) => c.selected || c.primary).map((c) => c.id)));
  /** What each calendar holds over each stretch of days read so far. */
  const [held, setHeld] = useState<Record<string, Event[]>>({});
  const [hits, setHits] = useState<{ q: string; items: Item[] } | null>(null);
  const [faults, setFaults] = useState<Record<string, string>>({});
  const [side, setSide] = useState<"open" | "shut" | null>(null);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [rule, setRule] = useState<{ id: string; recurrence: string[] | undefined } | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [question, setQuestion] = useState<{ about: Question; answer: (choice: Choice | null) => void } | null>(null);
  const [drift, setDrift] = useState<{ key: string; start: string; end: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  /** Counts the changes made, so a read that began before one does not show the days as they were. */
  const writes = useRef(0);
  /** Counts the searches made, so a slow one does not show over a later one. */
  const searches = useRef(0);
  /** The press that closed the card, so its click does not also make an event. */
  const closing = useRef(false);

  const range = useMemo(() => (mode === "month" ? weeks(at) : mode === "week" ? days(monday(at), 7) : [at]), [mode, at]);
  const from = range[0] ?? at;
  const to = add(range[range.length - 1] ?? at, 1);
  const slot = (id: string) => `${id}|${from}|${to}`;
  const ticked = calendars.filter((c) => shown.has(c.id));

  const refresh = useCallback(async () => {
    const began = writes.current;
    const asked = calendars.filter((c) => shown.has(c.id));
    const got = await Promise.all(asked.map(async (c) => ({ c, answer: await events(c.id, from, to) })));
    if (began !== writes.current) return;
    setHeld((h) => ({ ...h, ...Object.fromEntries(got.flatMap(({ c, answer }) => (answer.ok ? [[`${c.id}|${from}|${to}`, answer.data]] : []))) }));
    setFaults(Object.fromEntries(got.flatMap(({ c, answer }) => (answer.ok ? [] : [[nameOf(c), answer.message]]))));
  }, [calendars, shown, from, to]);
  useEffect(() => {
    const first = setTimeout(refresh);
    const timer = setInterval(() => (document.hidden ? undefined : void refresh()), POLL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [refresh]);

  const find = useCallback(async () => {
    searches.current += 1;
    const began = searches.current;
    if (!sought) return;
    const day = dayOf(new Date());
    const asked = calendars.filter((c) => shown.has(c.id));
    const got = await Promise.all(asked.map(async (c) => ({ c, answer: await events(c.id, add(day, -SEARCH_DAYS), add(day, SEARCH_DAYS), sought) })));
    if (began !== searches.current) return;
    const items = got.flatMap(({ c, answer }) => (answer.ok ? answer.data.map((e) => placed(e, c)) : []));
    setHits({ q: sought, items: items.sort((a, b) => a.from.localeCompare(b.from) || a.a - b.a) });
    setFaults(Object.fromEntries(got.flatMap(({ c, answer }) => (answer.ok ? [] : [[nameOf(c), answer.message]]))));
  }, [calendars, shown, sought]);
  useEffect(() => {
    const rest = setTimeout(find, TYPING_MS);
    return () => clearTimeout(rest);
  }, [find]);
  /** The reads of the days shown now: a change that took a while ends on these, not on those it began on. */
  const reads = useRef({ refresh, find });
  useEffect(() => {
    reads.current = { refresh, find };
  }, [refresh, find]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  const items = ticked.flatMap((c) =>
    (held[slot(c.id)] ?? []).map((e) => {
      const item = placed(e, c);
      return drift?.key === keyOf(item) ? placed({ ...e, start: { dateTime: drift.start }, end: { dateTime: drift.end } }, c) : item;
    }),
  );
  const loading = sought ? hits?.q !== sought : ticked.some((c) => !held[slot(c.id)] && !faults[nameOf(c)]);
  const card = opened && ([...items, ...(hits?.items ?? [])].find((i) => keyOf(i) === keyOf(opened.item)) ?? opened.item);

  /** Move the window's address; what is not said stays, and an empty value goes. */
  const go = (part: { view?: Mode; day?: string; q?: string }, replace = false) => {
    const next = new URLSearchParams({ view: mode, day: at, ...(q ? { q } : {}), ...part });
    if (!next.get("q")) next.delete("q");
    const href = `/${SERVICE}?${next}`;
    setOpened(null);
    return replace ? router.replace(href) : router.push(href);
  };
  const toDay = (day: string) => {
    setSide((s) => (s === "open" ? null : s));
    go({ day, q: "" });
  };
  const step = (by: number) => toDay(mode === "month" ? monthOf(at, by) : add(at, mode === "week" ? 7 * by : by));

  const ask = (about: Question) =>
    new Promise<Choice | null>((resolve) =>
      setQuestion({
        about,
        answer: (choice) => {
          setQuestion(null);
          resolve(choice);
        },
      }),
    );

  /** Read everything again after a change. */
  const reread = async () => {
    writes.current += 1;
    await Promise.all([reads.current.refresh(), reads.current.find()]);
  };

  /** Look for a Meet link until Google has made it. */
  const awaitLink = async (calendar: string, id: string) => {
    for (let i = 0; i < LINK.times; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, LINK.ms));
      const got = await read(calendar, id);
      if (!got.ok) return;
      if (got.data.conferenceData?.createRequest?.status?.statusCode !== "pending") return void reread();
    }
  };

  /** What came of a change, shown: why it failed comes back for the form to say. */
  const settle = async (done: Done): Promise<string | null> => {
    if (!done.ok) return done.message;
    setToast({ said: done.said, undo: done.undo });
    await reread();
    if (done.event?.conferenceData?.createRequest?.status?.statusCode === "pending") void awaitLink(done.calendar, done.event.id);
    return null;
  };
  /** A change made outside the form: it says its own failure. */
  const act = async (work: () => Promise<Done>): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    const done = await work();
    const failed = await settle(done);
    setBusy(false);
    if (failed) setToast({ said: failed });
    return done.ok;
  };

  const open: Acts["open"] = (item, rect) => {
    setOpened({ item, at: rect });
    if (!item.event.recurringEventId) return;
    void seriesOf(item).then((got) => got.ok && setRule({ id: item.event.id, recurrence: got.data?.event.recurrence }));
  };

  const compose = (day: string, minutes?: number) => {
    const usable = writable(calendars);
    const home = usable.find((c) => c.primary) ?? usable[0];
    if (!home) return setToast({ said: "None of your calendars can take a new event." });
    const next = day === today ? (now.getHours() + 1) * 60 : 9 * 60;
    setSide((s) => (s === "open" ? null : s));
    setEditing({ item: null, series: null, was: null, start: blank(home.id, day, minutes ?? next) });
  };

  const edit = async (item: Item) => {
    setBusy(true);
    // Read again first, so the form opens on the event as it is now.
    const [current, series] = await Promise.all([read(item.calendar.id, item.event.id), seriesOf(item)]);
    setBusy(false);
    if (!current.ok) return setToast({ said: current.message });
    if (!series.ok) return setToast({ said: series.message });
    const fresh = placed(current.data, item.calendar);
    const was = drafted(fresh, series.data?.event.recurrence ?? current.data.recurrence);
    setOpened(null);
    setEditing({ item: fresh, series: series.data, was, start: was });
  };

  const save = async (draft: Draft, send: boolean): Promise<string | null> => {
    if (!editing) return null;
    const { item, was, series } = editing;
    const done = item && was ? await changed(item, was, series, draft, send, ask) : await made(draft, send);
    if (!done.ok) return done.message;
    setEditing(null);
    setShown((s) => new Set([...s, draft.calendar]));
    if (!item) go({ day: draft.from, q: "" });
    return settle(done);
  };

  const drop: Acts["drop"] = (item, over, later) => {
    if (busy) return;
    const start = date(add(item.from, over), item.a + later);
    const end = date(add(item.to, over), item.b + later);
    setDrift({ key: keyOf(item), start: start.toISOString(), end: end.toISOString() });
    const to = (was: Draft) => ({ ...was, from: dayOf(start), a: clock(minutesOf(start)), to: dayOf(end), b: clock(minutesOf(end)) });
    void act(() => dropped(item, to, ask)).then(() => setDrift(null));
  };

  const acts: Acts = {
    open,
    create: (day, minutes) => {
      if (closing.current) {
        closing.current = false;
        return;
      }
      compose(day, minutes);
    },
    day: (day) => go({ view: "day", day, q: "" }),
    drop,
  };

  const undo = async (back: () => Promise<Answer<unknown>>) => {
    setToast(null);
    const got = await back();
    setToast({ said: got.ok ? "Change undone" : got.message });
    await reread();
  };

  const last = range[range.length - 1] ?? at;
  const month = narrow ? "short" : "long";
  const title = sought
    ? "Search results"
    : mode === "day"
      ? said(at, { day: "numeric", month, year: narrow ? undefined : "numeric" })
      : mode === "month" || from.slice(0, 7) === last.slice(0, 7)
        ? said(at, { month, year: "numeric" })
        : `${said(from, { month: "short" })} to ${said(last, { month: "short", year: "numeric" })}`;
  const seek = (value: string) => go({ q: value }, !!q);

  return (
    <div className={cn("gc", side)} onPointerDownCapture={() => (closing.current = !!opened)}>
      <header className="gc-bar">
        <Button variant="ghost" className="gc-icon" aria-label="Show or hide sidebar" onClick={() => setSide((s) => (s ? null : window.innerWidth <= 900 ? "open" : "shut"))}>
          <Icons.Menu />
        </Button>
        <h1 className="gc-brand">
          <Mark slug={SERVICE} />
          <span>Calendar</span>
        </h1>
        <Button variant="ghost" className="gc-pill" onClick={() => toDay(today)}>
          Today
        </Button>
        <Button variant="ghost" className="gc-icon" aria-label={`Previous ${mode}`} onClick={() => step(-1)}>
          <Icons.ChevronLeft />
        </Button>
        <Button variant="ghost" className="gc-icon" aria-label={`Next ${mode}`} onClick={() => step(1)}>
          <Icons.ChevronRight />
        </Button>
        <h2 className="gc-title" aria-live="polite">
          {title}
          {loading ? <Working label="Loading events" /> : null}
        </h2>
        <Search value={q} onChange={seek} />
        <Select value={mode} onValueChange={(view) => go({ view: view as Mode, q: "" })}>
          <SelectTrigger className="gc-pill" aria-label="View">
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper" align="end">
            {MODES.map(([name, label]) => (
              <SelectItem key={name} value={name}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </header>
      <aside className="gc-side" aria-label="Calendars">
        <Button variant="ghost" className="gc-new" onClick={() => compose(at)}>
          <Icons.Add />
          Create
        </Button>
        <Search value={q} onChange={seek} />
        <Mini at={at} today={today} go={toDay} />
        <Ticks title="My calendars" all={calendars.filter((c) => c.accessRole === "owner")} shown={shown} toggle={(id) => setShown((s) => new Set(s.has(id) ? [...s].filter((x) => x !== id) : [...s, id]))} />
        <Ticks title="Other calendars" all={calendars.filter((c) => c.accessRole !== "owner")} shown={shown} toggle={(id) => setShown((s) => new Set(s.has(id) ? [...s].filter((x) => x !== id) : [...s, id]))} />
      </aside>
      <main className="gc-main">
        <section className="gc-panel" aria-label="Events">
          <div className="gc-view" key={sought ? "search" : mode}>
            {sought ? hits && <Hits items={hits.items} acts={acts} /> : mode === "month" ? <Month at={at} items={items} today={today} narrow={narrow} acts={acts} /> : <Hours shown={range} items={items} now={now} today={today} acts={acts} />}
          </div>
          {Object.entries(faults).map(([name, message]) => (
            <p key={name} className="gc-bad" role="alert">
              Couldn’t read {name}. {message}
            </p>
          ))}
        </section>
        <Button variant="ghost" className="gc-new gc-fab" aria-label="Create" onClick={() => compose(at)}>
          <Icons.Add />
        </Button>
      </main>
      {opened && card && !editing ? (
        <Card
          item={card}
          recurrence={rule?.id === card.event.id ? rule.recurrence : undefined}
          at={opened.at}
          busy={busy}
          onClose={() => (question ? undefined : setOpened(null))}
          onEdit={() => void edit(card)}
          onDelete={() => void act(() => removed(card, ask)).then((done) => done && setOpened(null))}
          onReply={(reply) => void act(() => replied(card, reply, ask))}
        />
      ) : null}
      {editing ? <Form was={editing.was} start={editing.start} calendars={calendars} save={save} onClose={() => setEditing(null)} /> : null}
      {question ? <Ask question={question.about} answer={question.answer} /> : null}
      <div role="status">
        {toast ? (
          <div className="gc-toast">
            <span>{toast.said}</span>
            {toast.undo ? (
              <Button variant="ghost" onClick={() => toast.undo && void undo(toast.undo)}>
                Undo
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
