// The panel's views: the hours of a day or a week, a month's weeks, and what a search found.
import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { SAID } from "./card";
import { editable, hueOf, ink, invited, keyOf, long, order, timeOf, titleOf, type Item } from "./event";
import { DAY_MINUTES, add, clock, days, minutesOf, monday, monthOf, said } from "./time";

/** An hour's height, `--h` in look.ts. */
const HOUR = 48;
/** Where the hours open: a little before eight. */
const OPENING = 7.75 * HOUR;
/** The least height an event is drawn at, in minutes, so its title can be read. */
const LEAST = 25;
/** A drag lands on the quarter hour. */
const STEP = 15;
/** How far the pointer goes before a press is a drag. */
const SLIP = 5;

export type Acts = {
  open: (item: Item, at: DOMRect) => void;
  create: (day: string, minutes?: number) => void;
  day: (day: string) => void;
  drop: (item: Item, days: number, minutes: number) => void;
};

const colours = (i: Item) => ({ "--c": hueOf(i), "--k": ink(hueOf(i)) }) as CSSProperties;
/** How the user answered someone's invitation, as the block shows it. */
const look = (i: Item) => {
  const reply = invited(i.event)?.responseStatus;
  return cn((reply === "needsAction" || reply === "tentative") && "wait", reply === "declined" && "said");
};
/** What the block says by its colours too: how the user answered, when someone invited them. */
const label = (i: Item) => {
  const reply = invited(i.event)?.responseStatus;
  return `${titleOf(i)}, ${timeOf(i)}${reply ? `, ${SAID[reply]}` : ""}`;
};
const on = (items: Item[], day: string) => items.filter((i) => i.from <= day && i.to >= day).sort(order);
const dated = (day: string) => said(day, { weekday: "long", day: "numeric", month: "long" });

function Chip({ item, acts, timed = false }: { item: Item; acts: Acts; timed?: boolean }) {
  const time = timed && !long(item);
  return (
    <Button
      variant="ghost"
      className={cn("gc-chip", time && "time", look(item))}
      style={colours(item)}
      aria-label={label(item)}
      onClick={(e) => {
        e.stopPropagation();
        acts.open(item, e.currentTarget.getBoundingClientRect());
      }}
    >
      {time ? <i>{clock(item.a)} </i> : null}
      {titleOf(item)}
    </Button>
  );
}

type Lane = { item: Item; lane: number; of: number };
/** A day's events side by side where they overlap: each its lane, and how many lanes its group has. */
function lanes(items: Item[]): Lane[] {
  const out: Lane[] = [];
  let group: Lane[] = [];
  let end = -1;
  const close = () => {
    const of = Math.max(0, ...group.map((g) => g.lane)) + 1;
    out.push(...group.map((g) => ({ ...g, of })));
    group = [];
  };
  for (const item of items) {
    if (item.a >= end) {
      close();
      end = -1;
    }
    const taken = group.filter((g) => Math.max(g.item.b, g.item.a + LEAST) > item.a).map((g) => g.lane);
    let lane = 0;
    while (taken.includes(lane)) lane += 1;
    group.push({ item, lane, of: 1 });
    end = Math.max(end, item.b, item.a + LEAST);
  }
  close();
  return out;
}

/** One event on the hours; one the user may change is dragged to another time or day. */
function Block({ lane: { item, lane, of }, column, columns, acts }: { lane: Lane; column: number; columns: number; acts: Acts }) {
  const [drag, setDrag] = useState<{ x: number; y: number; width: number; days: number; minutes: number } | null>(null);
  const dragged = useRef(false);
  const tall = Math.max(item.b - item.a, LEAST);
  const short = tall <= 40;

  const press = (e: PointerEvent<HTMLButtonElement>) => {
    dragged.current = false;
    if (e.pointerType !== "mouse" || e.button || !editable(item)) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ x: e.clientX, y: e.clientY, width: e.currentTarget.parentElement?.offsetWidth ?? 1, days: 0, minutes: 0 });
  };
  const slide = (e: PointerEvent) => {
    if (!drag) return;
    const x = e.clientX - drag.x;
    const y = e.clientY - drag.y;
    if (!dragged.current && Math.hypot(x, y) < SLIP) return;
    dragged.current = true;
    const over = Math.max(-column, Math.min(columns - 1 - column, Math.round(x / drag.width)));
    const later = Math.max(-item.a, Math.min(DAY_MINUTES - item.b, Math.round(((y / HOUR) * 60) / STEP) * STEP));
    setDrag({ ...drag, days: over, minutes: later });
  };
  const release = () => {
    setDrag(null);
    if (drag && (drag.days || drag.minutes)) acts.drop(item, drag.days, drag.minutes);
  };

  return (
    <Button
      variant="ghost"
      aria-label={label(item)}
      className={cn("gc-ev", short && "short", tall <= 60 && "one", look(item), drag && (drag.days || drag.minutes) && "drag")}
      style={{
        ...colours(item),
        top: (item.a / 60) * HOUR + 1,
        height: (tall / 60) * HOUR - 2,
        left: `calc(${(100 * lane) / of}% + 1px)`,
        width: `calc(${100 / of}% - ${lane === of - 1 ? 8 : 3}px)`,
        transform: drag ? `translate(${drag.days * drag.width}px, ${(drag.minutes / 60) * HOUR}px)` : undefined,
      }}
      onPointerDown={press}
      onPointerMove={slide}
      onPointerUp={release}
      onPointerCancel={() => setDrag(null)}
      onClick={(e) => {
        e.stopPropagation();
        if (!dragged.current) acts.open(item, e.currentTarget.getBoundingClientRect());
      }}
    >
      {short ? (
        <span>
          <b>{titleOf(item)}</b>, {clock(item.a)}
        </span>
      ) : (
        <>
          <b>{titleOf(item)}</b>
          <span>
            {clock(item.a)} to {clock(item.b)}
          </span>
        </>
      )}
    </Button>
  );
}

export function Hours({ shown, items, now, today, acts }: { shown: string[]; items: Item[]; now: Date; today: string; acts: Acts }) {
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (top.current?.parentElement) top.current.parentElement.scrollTop = OPENING;
  }, []);
  const create = (day: string) => (e: MouseEvent<HTMLDivElement>) => {
    const half = Math.floor((e.clientY - e.currentTarget.getBoundingClientRect().top) / (HOUR / 2));
    acts.create(day, Math.min(half * 30, DAY_MINUTES - 30));
  };
  return (
    <div ref={top} style={{ "--n": shown.length } as CSSProperties}>
      <div className="gc-head">
        <div />
        {shown.map((day) => (
          <div key={day}>
            {said(day, { weekday: "short" })}
            <Button variant="ghost" className={cn("gc-num", day === today && "now")} aria-label={dated(day)} aria-current={day === today ? "date" : undefined} onClick={() => acts.day(day)}>
              {Number(day.slice(8))}
            </Button>
            {on(items, day).filter(long).map((i) => <Chip key={keyOf(i)} item={i} acts={acts} />)}
          </div>
        ))}
      </div>
      <div className="gc-grid">
        <div className="gc-hours" aria-hidden>
          {Array.from({ length: 23 }, (_, i) => (
            <span key={i} style={{ top: (i + 1) * HOUR }}>
              {clock((i + 1) * 60)}
            </span>
          ))}
        </div>
        {shown.map((day, column) => (
          <div key={day} role="group" aria-label={dated(day)} className="gc-col" onClick={create(day)}>
            {lanes(on(items, day).filter((i) => !long(i))).map((lane) => (
              <Block key={keyOf(lane.item)} lane={lane} column={column} columns={shown.length} acts={acts} />
            ))}
            {day === today ? <div className="gc-tick" style={{ top: (minutesOf(now) / 60) * HOUR }} /> : null}
          </div>
        ))}
      </div>
    </div>
  );
}

/** The days a month's view draws: whole weeks, five or six of them. */
export function weeks(day: string): string[] {
  const first = monday(monthOf(day));
  return days(first, add(first, 35) < monthOf(day, 1) ? 42 : 35);
}

export function Month({ at, items, today, narrow, acts }: { at: string; items: Item[]; today: string; narrow: boolean; acts: Acts }) {
  const shown = weeks(at);
  const room = narrow ? 2 : 3;
  return (
    <div className="gc-month">
      {shown.slice(0, 7).map((day) => (
        <span key={day}>{said(day, { weekday: "short" })}</span>
      ))}
      {shown.map((day) => {
        const here = on(items, day);
        return (
          <div key={day} role="group" aria-label={dated(day)} className={cn("gc-cell", day.slice(0, 7) !== at.slice(0, 7) && "off")} onClick={() => acts.create(day)}>
            <Button
              variant="ghost"
              className={cn("gc-num", day === today && "now")}
              aria-label={dated(day)}
              aria-current={day === today ? "date" : undefined}
              onClick={(e) => {
                e.stopPropagation();
                acts.day(day);
              }}
            >
              {Number(day.slice(8))}
            </Button>
            {here.slice(0, room).map((i) => (
              <Chip key={keyOf(i)} item={i} acts={acts} timed />
            ))}
            {here.length > room ? (
              <Button
                variant="ghost"
                className="gc-more"
                aria-label={`${here.length - room} more on ${dated(day)}`}
                onClick={(e) => {
                  e.stopPropagation();
                  acts.day(day);
                }}
              >
                {here.length - room} more
              </Button>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

export function Hits({ items, acts }: { items: Item[]; acts: Acts }) {
  if (!items.length) return <p className="gc-empty">No events match your search.</p>;
  return items.map((i) => (
    <Button key={keyOf(i)} variant="ghost" className="gc-hit" aria-label={label(i)} onClick={(e) => acts.open(i, e.currentTarget.getBoundingClientRect())}>
      <span>{said(i.from, { day: "numeric", month: "short", year: "numeric" })}</span>
      <span className="when gc-dim">{i.all ? "All day" : `${clock(i.a)} to ${clock(i.b)}`}</span>
      <b>
        <span className="gc-dot" style={colours(i)} />
        {titleOf(i)}
      </b>
    </Button>
  ));
}
