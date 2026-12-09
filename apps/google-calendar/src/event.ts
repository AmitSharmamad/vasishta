// An event between Google's shape and the window's: where it sits on the grid
// (an Item), what the form holds (a Draft), and the fields a save sends, which
// are only those the user changed.
import type { Attendee, Calendar, Event, Fields, When } from "./google";
import { DAY_MINUTES, ZONE, add, clock, date, dayOf, gap, minutesOf, said, weekday } from "./time";

/** An event's place: its first and last day, and its minutes on them. */
export type Item = { event: Event; calendar: Calendar; all: boolean; from: string; to: string; a: number; b: number };

export function placed(event: Event, calendar: Calendar): Item {
  const { start, end } = event;
  if (start.date) {
    // Google's last day of an all-day event is the day after it.
    const last = add(end.date ?? start.date, -1);
    return { event, calendar, all: true, from: start.date, to: last < start.date ? start.date : last, a: 0, b: 0 };
  }
  const s = new Date(start.dateTime ?? "");
  const e = new Date(end.dateTime ?? "");
  const at = { event, calendar, all: false, from: dayOf(s), to: dayOf(e), a: minutesOf(s), b: minutesOf(e) };
  // One that ends at midnight belongs to the day it ends, not to the next.
  return at.b === 0 && at.to > at.from ? { ...at, to: add(at.to, -1), b: DAY_MINUTES } : at;
}

export const keyOf = (i: Item) => `${i.calendar.id}|${i.event.id}`;
/** Drawn across the top of its days, not on the hours. */
export const long = (i: Item) => i.all || i.from !== i.to;
export const titleOf = (i: Item) => i.event.summary || (i.calendar.accessRole === "owner" || i.calendar.accessRole === "writer" ? "(No title)" : "Busy");
export const nameOf = (c: Calendar) => c.summaryOverride ?? c.summary;
export const order = (p: Item, q: Item) => Number(long(q)) - Number(long(p)) || p.a - q.a || q.b - p.b;

export function timeOf(i: Item): string {
  const how = { weekday: "long", day: "numeric", month: "long" } as const;
  const first = said(i.from, how);
  const last = said(i.to, how);
  if (i.all) return i.from === i.to ? first : `${first} to ${last}`;
  return i.from === i.to ? `${first}, ${clock(i.a)} to ${clock(i.b)}` : `${first}, ${clock(i.a)} to ${last}, ${clock(i.b)}`;
}

const writes = (c: Calendar) => c.accessRole !== "reader" && c.accessRole !== "freeBusyReader";
export const writable = (all: Calendar[]) => all.filter(writes);
/** The user's own entry on an event someone else made. */
export const invited = (e: Event) => (e.organizer?.self ? undefined : e.attendees?.find((a) => a.self));
/** Google's own kinds (a birthday, a working location) are not changed here. */
export const editable = (i: Item) => writes(i.calendar) && (i.event.eventType ?? "default") === "default" && (!invited(i.event) || i.event.guestsCanModify === true);
export const removable = (i: Item) => writes(i.calendar);

// Colours: Google's eleven for an event, by its colorId, else its calendar's.
export const HUES = [
  ["1", "Lavender", "#a4bdfc"],
  ["2", "Sage", "#7ae7bf"],
  ["3", "Grape", "#dbadff"],
  ["4", "Flamingo", "#ff887c"],
  ["5", "Banana", "#fbd75b"],
  ["6", "Tangerine", "#ffb878"],
  ["7", "Peacock", "#46d6db"],
  ["8", "Graphite", "#e1e1e1"],
  ["9", "Blueberry", "#5484ed"],
  ["10", "Basil", "#51b749"],
  ["11", "Tomato", "#dc2127"],
] as const;
export const tint = (c: Calendar | undefined) => c?.backgroundColor ?? "#0b6bcb";
export const hueOf = (i: Item) => HUES.find(([id]) => id === i.event.colorId)?.[2] ?? tint(i.calendar);

/** The ink that reads on a colour: dark or white, whichever stands out more (WCAG's luminance). */
export function ink(hex: string): string {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (light + 0.05) >= (light + 0.05) / 0.0623 ? "#ffffff" : "#1d1d1d";
}

/** How often an event repeats; `custom` is a rule made elsewhere, kept as it is. */
export type Repeat = "none" | "daily" | "weekday" | "weekly" | "monthly" | "custom";
const CODES = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];
const rules = (from: string) => ({
  daily: "FREQ=DAILY",
  weekday: "BYDAY=MO,TU,WE,TH,FR;FREQ=WEEKLY",
  weekly: `BYDAY=${CODES[weekday(from)]};FREQ=WEEKLY`,
  monthly: `BYMONTHDAY=${Number(from.slice(8))};FREQ=MONTHLY`,
});

export function repeatOf(recurrence: string[] | undefined, from: string): Repeat {
  if (!recurrence?.length) return "none";
  const [line = ""] = recurrence;
  if (recurrence.length > 1 || !line.startsWith("RRULE:")) return "custom";
  const rule = line
    .slice("RRULE:".length)
    .split(";")
    .filter((part) => !part.startsWith("WKST=") && part !== "INTERVAL=1")
    .sort()
    .join(";");
  if (rule === "FREQ=WEEKLY") return "weekly";
  if (rule === "FREQ=MONTHLY") return "monthly";
  const known = Object.entries(rules(from)).find(([, text]) => text === rule);
  return known ? (known[0] as Repeat) : "custom";
}

export const repeats = (from: string): Record<Repeat, string> => ({
  none: "Does not repeat",
  daily: "Every day",
  weekday: "Every weekday, Monday to Friday",
  weekly: `Weekly on ${said(from, { weekday: "long" })}`,
  monthly: `Monthly on day ${Number(from.slice(8))}`,
  custom: "Repeats on its own pattern",
});

export const REMINDERS: Record<string, string> = {
  default: "Calendar default",
  none: "No reminder",
  m0: "At the start",
  m10: "10 minutes before",
  m30: "30 minutes before",
  m60: "1 hour before",
  m1440: "1 day before",
  custom: "As set now",
};
export function reminderOf(event: Event): string {
  if (!event.reminders || event.reminders.useDefault) return "default";
  const [first, ...rest] = event.reminders.overrides ?? [];
  if (!first) return "none";
  const name = `m${first.minutes}`;
  return !rest.length && first.method === "popup" && name in REMINDERS ? name : "custom";
}

/** What the form holds. The times are `HH:MM`, and an all-day event's last day is its own. */
export type Draft = {
  title: string;
  all: boolean;
  from: string;
  a: string;
  to: string;
  b: string;
  repeat: Repeat;
  guests: string[];
  meet: boolean;
  location: string;
  description: string;
  calendar: string;
  reminder: string;
  free: boolean;
  visibility: string;
  hue: string;
};

export function blank(calendar: string, from: string, at: number): Draft {
  // An hour past the day's last is the next day's.
  const start = date(from, at);
  const end = date(from, at + 60);
  return {
    title: "", all: false, from: dayOf(start), a: clock(minutesOf(start)), to: dayOf(end), b: clock(minutesOf(end)), repeat: "none", guests: [], meet: false,
    location: "", description: "", calendar, reminder: "default", free: false, visibility: "default", hue: "",
  };
}

/** A description as text: Google's own editor writes it as HTML. A link keeps its address. */
export function words(html: string): string {
  const page = new DOMParser().parseFromString(html.replaceAll("\n", "<br>"), "text/html");
  page.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
  page.querySelectorAll("p, li, div").forEach((block) => block.append("\n"));
  page.querySelectorAll("a[href]").forEach((a) => {
    const to = a.getAttribute("href") ?? "";
    if (!to.includes(a.textContent ?? "")) a.append(` (${to})`);
  });
  return (page.body.textContent ?? "").trim();
}

/** An event as the form opens on it; a repeating one's rule is on its series, not on the one time. */
export function drafted(i: Item, recurrence: string[] | undefined): Draft {
  const { event } = i;
  const end = i.b === DAY_MINUTES ? { to: add(i.to, 1), b: "00:00" } : { to: i.to, b: clock(i.b) };
  return {
    title: event.summary ?? "",
    all: i.all,
    from: i.from,
    ...(i.all ? { a: "09:00", to: i.to, b: "10:00" } : { a: clock(i.a), ...end }),
    repeat: repeatOf(recurrence, i.from),
    guests: event.attendees?.map((a) => a.email) ?? [],
    meet: !!event.conferenceData,
    location: event.location ?? "",
    description: words(event.description ?? ""),
    calendar: i.calendar.id,
    reminder: reminderOf(event),
    free: event.transparency === "transparent",
    visibility: event.visibility === "confidential" ? "private" : (event.visibility ?? "default"),
    hue: event.colorId ?? "",
  };
}

const TIMES = ["all", "from", "a", "to", "b"] as const;
export const retimed = (draft: Draft, was: Draft) => TIMES.some((name) => draft[name] !== was[name]);

/** The start and end of a draft. The half not used is sent as null, so a change between all day and timed drops it. */
export const times = (d: Draft): { start: Required<When>; end: Required<When> } =>
  d.all
    ? { start: { date: d.from, dateTime: null, timeZone: null }, end: { date: add(d.to, 1), dateTime: null, timeZone: null } }
    : { start: { date: null, dateTime: `${d.from}T${d.a}:00`, timeZone: ZONE }, end: { date: null, dateTime: `${d.to}T${d.b}:00`, timeZone: ZONE } };

/** A request for a new Meet link; its id is fresh, since Google answers a used one with the old link. */
function link(): Fields {
  const id = [...crypto.getRandomValues(new Uint8Array(16))].map((n) => n.toString(16).padStart(2, "0")).join("");
  return { createRequest: { requestId: id, conferenceSolutionKey: { type: "hangoutsMeet" } } };
}

/** The fields that differ between a draft and what it was. `at` is the draft whose days are
 *  sent: the series' own, when the change is to all of it. The guests are the caller's to add. */
export function changes(draft: Draft, was: Draft, at: Draft = draft): Fields {
  const out: Fields = {};
  const moved = retimed(draft, was);
  const repeat = draft.repeat !== was.repeat;
  if (draft.title !== was.title) out.summary = draft.title;
  // A repeating event needs its time zone, which one that was single may not have; one that stops repeating stays on the day it was changed on.
  if (moved || (repeat && (was.repeat === "none" || draft.repeat === "none"))) Object.assign(out, times(at));
  if (draft.repeat === "none" && repeat) out.recurrence = null;
  else if (draft.repeat !== "none" && draft.repeat !== "custom" && (repeat || moved)) out.recurrence = [`RRULE:${rules(draft.from)[draft.repeat]}`];
  if (draft.meet !== was.meet) out.conferenceData = draft.meet ? link() : null;
  if (draft.location !== was.location) out.location = draft.location;
  if (draft.description !== was.description) out.description = draft.description;
  if (draft.reminder !== was.reminder) out.reminders = reminders(draft.reminder);
  if (draft.free !== was.free) out.transparency = draft.free ? "transparent" : "opaque";
  if (draft.visibility !== was.visibility) out.visibility = draft.visibility;
  if (draft.hue !== was.hue) out.colorId = draft.hue || null;
  return out;
}

function reminders(name: string): Fields {
  if (name === "default") return { useDefault: true, overrides: [] };
  return { useDefault: false, overrides: name === "none" ? [] : [{ method: "popup", minutes: Number(name.slice(1)) }] };
}

/** A new event's fields: all that differ from an empty one, with its times. */
export function fresh(draft: Draft): Fields {
  const empty = { ...blank(draft.calendar, draft.from, 0), all: draft.all, from: draft.from, a: draft.a, to: draft.to, b: draft.b };
  const set = (w: When) => Object.fromEntries(Object.entries(w).filter(([, value]) => value !== null));
  const { start, end } = times(draft);
  return { ...changes(draft, empty), start: set(start), end: set(end), ...(draft.guests.length ? invites(draft.guests) : {}) };
}

/** A change to all of a series, its days counted from the series' first time: `original` is where this one began. */
export function across(draft: Draft, series: Item, original: string): Draft {
  const from = add(series.from, gap(original, draft.from));
  return { ...draft, from, to: add(from, gap(draft.from, draft.to)) };
}

/** A guest list as it is sent: each guest already on the event as Google holds them, so no reply is lost, and the new ones by address. */
export const invites = (guests: string[], held: Attendee[] = []): Fields => {
  const attendees = guests.map((email) => ({ ...(held.find((a) => a.email === email) ?? { email }) }));
  return { attendees: attendees as { [key: string]: string | boolean }[] };
};

/** The fields that put an event back as it was before `sent`. */
export function before(event: Event, sent: Fields): Fields {
  const when = (w: When) => ({ date: w.date ?? null, dateTime: w.dateTime ?? null, timeZone: w.timeZone ?? null });
  const was = {
    summary: event.summary ?? "",
    start: when(event.start),
    end: when(event.end),
    recurrence: event.recurrence ?? null,
    location: event.location ?? "",
    description: event.description ?? "",
    reminders: { useDefault: event.reminders?.useDefault ?? true, overrides: event.reminders?.overrides ?? [] },
    transparency: event.transparency ?? "opaque",
    visibility: event.visibility ?? "default",
    colorId: event.colorId ?? null,
    attendees: event.attendees ?? [],
  };
  return Object.fromEntries(Object.entries(was).filter(([name]) => name in sent));
}
