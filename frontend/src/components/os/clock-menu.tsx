"use client";

// The top bar's clock, and the day it opens: the latest notifications on the
// left (a click marks one read and opens its chat, or Notifications), a month calendar
// with today lit and the live timers under it on the right. Read fresh each
// time it opens (app/os/actions today).
import { useState, useSyncExternalStore, useTransition } from "react";
import { today } from "@/app/os/actions";
import type { NotificationRow, TimerRow } from "@/lib/agent";
import { cronToEnglish } from "@/lib/cron";
import { Icons } from "@/lib/icons";
import { usePrefs } from "@/lib/prefs";
import { cn } from "@/lib/utils";
import { Working } from "@/components/motion";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SourceIcon, chatOf } from "@/components/vasishta/notifications-console";

type Day = { notes: NotificationRow[]; timers: TimerRow[] };

const WEEK = ["M", "T", "W", "T", "F", "S", "S"];

export function ClockMenu({ unread, onOpen }: { unread: number; onOpen: (href: string) => void }) {
  const { theme } = usePrefs();
  const [day, setDay] = useState<Day | null>(null);
  const [reading, startReading] = useTransition();
  const [open, setOpen] = useState(false);
  const show = (next: boolean) => {
    setOpen(next);
    if (next) startReading(async () => {
      const now = await today().catch(() => null);
      if (now) setDay(now);
    });
  };
  /** Opens a page, and closes the menu: on a phone it covers the screen. */
  const visit = (href: string) => {
    setOpen(false);
    onOpen(href);
  };
  const openNote = (note: NotificationRow) => {
    if (!note.read_at) fetch(`/api/agent/notifications/${encodeURIComponent(note.id)}/read`, { method: "POST" }).catch(() => {});
    visit(chatOf(note) ?? "/admin/notifications");
  };

  return (
    <Popover open={open} onOpenChange={show}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          aria-label={`Notifications${unread ? `, ${unread} unread` : ""}, and today`}
          className="gap-2 rounded-lg px-2 font-normal text-muted-foreground tabular-nums data-[state=open]:bg-wash data-[state=open]:text-foreground"
        >
          <span className="relative" aria-hidden>
            <Icons.Notifications className="text-foreground" />
            {unread ? <span className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-foreground" /> : null}
          </span>
          <span className="max-md:hidden">
            <Clock />
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={8} className="grid max-h-(--radix-popover-content-available-height) w-[37.5rem] overflow-y-auto grid-cols-[1fr_15.5rem] gap-4 rounded-xl p-3 shadow-raised max-md:w-[calc(100vw-1rem)] max-md:grid-cols-1">
        <section className="flex min-w-0 flex-col gap-2">
          <h2 className="label-sm flex items-center justify-between px-1">
            Notifications
            {reading ? <Working /> : null}
          </h2>
          {day && !day.notes.length ? <p className="px-1 py-6 text-center text-ui text-muted-foreground">You’re all caught up</p> : null}
          {/* The menu is drawn over the page, outside the desktop: the look is named here again for the app icons. */}
          <div data-os-desktop data-look={theme.look} className="contents">
            {day?.notes.map((note) => (
              <Button
                key={note.id}
                variant="ghost"
                onClick={() => openNote(note)}
                className="h-auto items-start justify-start gap-2 rounded-lg bg-card p-2 text-left whitespace-normal shadow-card hover:bg-secondary"
              >
                <SourceIcon note={note} />
                <span className="flex min-w-0 flex-col gap-1">
                  <span className={cn("line-clamp-2 text-ui", note.read_at ? "text-muted-foreground" : "text-foreground")}>{note.message}</span>
                  <span className="text-xs text-faint tabular-nums">{ago(note.received_at)}</span>
                </span>
              </Button>
            ))}
          </div>
          <Button variant="ghost" size="sm" onClick={() => visit("/admin/notifications")} className="self-start text-muted-foreground">
            All notifications
          </Button>
        </section>
        <section className="flex flex-col gap-3">
          <Month />
          <div className="flex flex-col gap-2 rounded-lg bg-card p-2 shadow-card">
            <h2 className="label-sm">Timers</h2>
            {day && !day.timers.length ? <p className="text-ui text-muted-foreground">None set</p> : null}
            {day?.timers.map((timer) => (
              <Button
                key={timer.id}
                variant="ghost"
                onClick={() => visit(`/clock/${timer.id}`)}
                className="h-auto flex-col items-start gap-0 px-2 py-1 text-left whitespace-normal"
              >
                <span className="text-ui text-foreground">{timer.label}</span>
                <span className="text-xs text-faint">{cronToEnglish(timer.config.cron)} (UTC)</span>
              </Button>
            ))}
          </div>
        </section>
      </PopoverContent>
    </Popover>
  );
}

/** This month, Monday first, today lit. */
function Month() {
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth(), 1);
  const lead = (first.getDay() + 6) % 7;
  const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return (
    <div className="flex flex-col gap-2">
      <div className="px-1">
        <div className="text-xs text-muted-foreground">{now.toLocaleDateString(undefined, { weekday: "long" })}</div>
        <div className="type-h2">{now.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}</div>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs tabular-nums">
        {WEEK.map((d, i) => (
          <span key={i} className="grid h-7 place-items-center text-faint">
            {d}
          </span>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={`lead${i}`} />
        ))}
        {Array.from({ length: days }, (_, i) => i + 1).map((d) => (
          <span
            key={d}
            aria-current={d === now.getDate() ? "date" : undefined}
            className={cn("grid h-7 place-items-center rounded-full", d === now.getDate() ? "bg-foreground font-semibold text-background" : "text-muted-foreground")}
          >
            {d}
          </span>
        ))}
      </div>
    </div>
  );
}

/** How long ago, in the words a notification list uses. */
function ago(at: string): string {
  const minutes = Math.round((Date.now() - Date.parse(at)) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.round(minutes / 60)} h ago`;
  return new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/** The date and time in the top bar, read again every few seconds; empty in the server HTML. */
function Clock() {
  return <>{useSyncExternalStore(everyFewSeconds, now, () => "")}</>;
}

function everyFewSeconds(fn: () => void): () => void {
  const timer = setInterval(fn, 10_000);
  return () => clearInterval(timer);
}

function now(): string {
  const at = new Date();
  return `${at.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })} ${at.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}`;
}
