// Google Calendar's own calls, each one a call of the desktop's fetch
// (atty/fetch.ts): the calendars, their events, and who is free when. An
// endpoint is written as the service's document writes it.
import { fetch, type RestCall } from "@/atty/fetch";
import { UNCONNECTED } from "@/components/os/apps/rest";
import { ZONE, date } from "./time";

export const SERVICE = "google-calendar";
const EVENTS = "/calendar/v3/calendars/{calendarId}/events";
const EVENT = `${EVENTS}/{eventId}`;

export type Calendar = {
  id: string;
  summary: string;
  summaryOverride?: string;
  primary?: boolean;
  selected?: boolean;
  backgroundColor?: string;
  accessRole: "freeBusyReader" | "reader" | "writer" | "writerWithoutPrivateAccess" | "owner";
  conferenceProperties?: { allowedConferenceSolutionTypes?: string[] };
};

export type When = { date?: string | null; dateTime?: string | null; timeZone?: string | null };
export type Reply = "needsAction" | "declined" | "tentative" | "accepted";
export type Attendee = { email: string; displayName?: string; self?: boolean; organizer?: boolean; responseStatus?: Reply };
export type Event = {
  id: string;
  summary?: string;
  description?: string;
  location?: string;
  start: When;
  end: When;
  recurrence?: string[];
  recurringEventId?: string;
  originalStartTime?: When;
  attendees?: Attendee[];
  organizer?: { email?: string; displayName?: string; self?: boolean };
  guestsCanModify?: boolean;
  conferenceData?: {
    createRequest?: { status?: { statusCode?: "pending" | "success" | "failure" } };
    conferenceSolution?: { name?: string };
    entryPoints?: { entryPointType: string; uri: string; label?: string }[];
  };
  reminders?: { useDefault?: boolean; overrides?: { method: string; minutes: number }[] };
  colorId?: string;
  transparency?: "opaque" | "transparent";
  visibility?: "default" | "public" | "private" | "confidential";
  eventType?: string;
};

/** The fields of an event a create or a change sends. */
export type Fields = Exclude<NonNullable<RestCall["body"]>, unknown[]>;
/** What a call came back as: Google's answer, or why there is none. */
export type Answer<T> = { ok: true; data: T } | { ok: false; connect: boolean; message: string };

async function google<T>(call: Omit<RestCall, "service">): Promise<Answer<T>> {
  const got = await fetch<T & { error?: { message?: string } }>({ service: SERVICE, ...call });
  if (!got.ok) return { ok: false, connect: UNCONNECTED.has(got.refusal ?? ""), message: got.message };
  const { status, body, ended } = got.out;
  if (status >= 400) return { ok: false, connect: false, message: body?.error?.message ?? `Google answered ${status}` };
  if (ended !== "closed") return { ok: false, connect: false, message: "Google’s answer was cut off" };
  return { ok: true, data: body };
}

/** Every item of a list Google answers in pages. */
async function every<T>(call: Omit<RestCall, "service">): Promise<Answer<T[]>> {
  const items: T[] = [];
  let page: string | undefined;
  do {
    const got = await google<{ items?: T[]; nextPageToken?: string }>({ ...call, query_params: { ...call.query_params, ...(page ? { pageToken: page } : {}) } });
    if (!got.ok) return got;
    items.push(...(got.data.items ?? []));
    page = got.data.nextPageToken;
  } while (page);
  return { ok: true, data: items };
}

export const calendars = () => every<Calendar>({ reason: "List your calendars", method: "GET", endpoint: "/calendar/v3/users/me/calendarList" });

/** A calendar's events from one day up to another, a repeating one as each of its times; `q` keeps those with the words. */
export const events = (calendarId: string, from: string, to: string, q?: string) =>
  every<Event>({
    reason: q ? "Search your events" : "List your events",
    method: "GET",
    endpoint: EVENTS,
    path_params: { calendarId },
    query_params: { singleEvents: true, orderBy: "startTime", timeMin: date(from).toISOString(), timeMax: date(to).toISOString(), maxResults: 2500, ...(q ? { q } : {}) },
  });

export const event = (calendarId: string, eventId: string) => google<Event>({ reason: "Read an event", method: "GET", endpoint: EVENT, path_params: { calendarId, eventId } });

/** Whether Google emails the guests about a change: always said, never left to its default. A
 *  meeting link is only made or taken off when the call also names the version that has them. */
const updates = (send: boolean, body: Fields = {}): Record<string, string | number> => ({
  sendUpdates: send ? "all" : "none",
  ...("conferenceData" in body ? { conferenceDataVersion: 1 } : {}),
});

export const create = (calendarId: string, body: Fields, send: boolean) =>
  google<Event>({ reason: "Create an event", method: "POST", endpoint: EVENTS, path_params: { calendarId }, query_params: updates(send, body), body });

export const change = (calendarId: string, eventId: string, body: Fields, send: boolean, reason = "Change an event") =>
  google<Event>({ reason, method: "PATCH", endpoint: EVENT, path_params: { calendarId, eventId }, query_params: updates(send, body), body });

export const remove = (calendarId: string, eventId: string, send: boolean) =>
  google<null>({ reason: "Delete an event", method: "DELETE", endpoint: EVENT, path_params: { calendarId, eventId }, query_params: updates(send) });

export const move = (calendarId: string, eventId: string, destination: string, send: boolean) =>
  google<Event>({ reason: "Move an event to another calendar", method: "POST", endpoint: `${EVENT}/move`, path_params: { calendarId, eventId }, query_params: { destination, ...updates(send) } });

export type Busy = { busy?: { start: string; end: string }[]; errors?: { reason: string }[] };
/** When each calendar is busy, by its id; one that is not shared with the user answers with errors. */
export const busy = (ids: string[], from: string, to: string) =>
  google<{ calendars: Record<string, Busy> }>({
    reason: "See when you and your guests are free",
    method: "POST",
    endpoint: "/calendar/v3/freeBusy",
    body: { timeMin: date(from).toISOString(), timeMax: date(to).toISOString(), timeZone: ZONE, items: ids.map((id) => ({ id })) },
  });
