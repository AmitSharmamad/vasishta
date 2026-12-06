"use client";

// Google Calendar: one or more calendars by id (an address like
// team@example.com or …@group.calendar.google.com) or by any calendar link
// that carries one — embed `src=`, share `cid=` (base64), or the public .ics
// address — in the side panel. Shows only calendars that are public or shared
// with the viewer.
import { Icons } from "@/lib/icons";
import { Doc } from "@/components/chat/render/embeds/doc";
import { host, webUrl } from "@/components/chat/render/embeds/frame";

const VIEWS = { week: "WEEK", month: "MONTH", agenda: "AGENDA" } as const;
const CALENDAR_ID = /^[^\s@/?&]+@[a-z0-9.-]+\.[a-z]{2,}$/i;

/** Base64 (URL-safe or not) as text; null when it is not base64. */
function base64(text: string): string | null {
  try {
    return atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  } catch {
    return null;
  }
}

/** A calendar id from an id or a calendar link; null when none can be read. */
export function parseCalendar(raw: string): string | null {
  const text = raw.trim();
  if (CALENDAR_ID.test(text)) return text;
  const url = webUrl(text);
  if (!url || host(url) !== "calendar.google.com") return null;
  const src = url.searchParams.get("src");
  if (src && CALENDAR_ID.test(src)) return src;
  const cid = url.searchParams.get("cid");
  if (cid) {
    const decoded = base64(cid);
    if (decoded && CALENDAR_ID.test(decoded)) return decoded;
    if (CALENDAR_ID.test(cid)) return cid;
  }
  // calendar.google.com/calendar/ical/{id}/public/basic.ics
  const parts = url.pathname.split("/").filter(Boolean);
  const ical = parts.indexOf("ical");
  const id =
    ical !== -1
      ? parts[ical + 1]?.replace(/%40/gi, "@").replace(/%23/g, "#")
      : undefined;
  return id && CALENDAR_ID.test(id) ? id : null;
}

export function GoogleCalendarEmbed({
  calendars,
  view,
  timezone,
  title,
}: {
  calendars: string[];
  view?: keyof typeof VIEWS;
  timezone?: string;
  title?: string;
}) {
  const ids = calendars
    .map(parseCalendar)
    .filter((id): id is string => id !== null);
  if (ids.length === 0)
    return (
      <p className="text-sm text-muted-foreground">
        No Google Calendar id or link to show: {calendars.join(", ")}
      </p>
    );
  const params = new URLSearchParams();
  ids.forEach((id) => params.append("src", id));
  params.set("mode", VIEWS[view ?? "week"]);
  if (timezone) params.set("ctz", timezone);
  params.set("showPrint", "0");
  const src = `https://calendar.google.com/calendar/embed?${params}`;
  const kind = "Google Calendar";
  return (
    <Doc
      src={src}
      title={title || kind}
      allow="fullscreen"
      kind={kind}
      icon={Icons.Schedule}
      open={{
        type: "GoogleCalendar",
        props: { calendars, view, timezone, title },
      }}
    />
  );
}
