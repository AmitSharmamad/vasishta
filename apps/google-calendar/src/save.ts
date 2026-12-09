// The changes the window makes, each the calls it takes: a new event, a change
// to one or to its series, a reply, a delete. Each answers what to say, and how
// to undo it when no one was told of it.
import type { Choice, Question } from "./ask";
import { across, before, changes, drafted, fresh, invited, invites, placed, retimed, timeOf, titleOf, type Draft, type Item } from "./event";
import { change, create, event, move, remove, type Answer, type Event, type Reply } from "./google";

/** What came of a change: done, with its event and its undo; stopped by the user; or why it failed. */
export type Done = { ok: true; said: string; event: Event | null; calendar: string; undo?: () => Promise<Answer<unknown>> } | { ok: false; message: string | null };
export type Asks = (question: Question) => Promise<Choice | null>;

const STOPPED: Done = { ok: false, message: null };
const sent = (send: boolean, word: string) => (send ? `. ${word} sent` : "");

/** The series a repeating event is one time of, with its rule; none for a single event. */
export async function seriesOf(item: Item): Promise<Answer<Item | null>> {
  if (!item.event.recurringEventId) return { ok: true, data: null };
  const got = await event(item.calendar.id, item.event.recurringEventId);
  return got.ok ? { ok: true, data: placed(got.data, item.calendar) } : got;
}

export async function made(draft: Draft, send: boolean): Promise<Done> {
  const got = await create(draft.calendar, fresh(draft), send);
  if (!got.ok) return got;
  const undo = () => remove(draft.calendar, got.data.id, false);
  return { ok: true, said: `Event created${sent(send, "Invitations")}`, event: got.data, calendar: draft.calendar, ...(send ? {} : { undo }) };
}

/** Why a change can't be made to one event of a series, or to all of it. */
function limits(draft: Draft, was: Draft): NonNullable<Question["series"]> {
  const whole = [draft.visibility !== was.visibility && "Visibility", draft.repeat !== was.repeat && "Repeat", draft.calendar !== was.calendar && "Calendar"].filter((name) => name !== false);
  const pattern = draft.from !== was.from && draft.repeat === was.repeat && (draft.repeat === "custom" || draft.repeat === "weekday");
  return {
    ...(whole.length ? { notOne: `${whole.join(" and ")} can only change for the whole series.` } : {}),
    ...(pattern ? { notAll: "This series repeats on set days, so only this event can move to another day." } : {}),
  };
}

/** A change to an event. `send` is whether the guests are told; null asks the user, if there are any. */
export async function changed(item: Item, was: Draft, series: Item | null, draft: Draft, send: boolean | null, ask: Asks): Promise<Done> {
  if (JSON.stringify(draft) === JSON.stringify(was)) return { ok: true, said: "Nothing changed", event: null, calendar: item.calendar.id };
  const guests = draft.guests.join() !== was.guests.join();
  const limit = series ? limits(draft, was) : null;
  if (limit?.notOne && limit.notAll) return { ok: false, message: "Save the move to another day on its own first." };
  const tell = send === null && draft.guests.length > 0;
  let choice: Choice = { all: false, send: send ?? false };
  if (series || tell) {
    const answer = await ask({ title: series ? "Change repeating event" : "Change event", about: titleOf(item), ok: "Save", series: limit, guests: tell });
    if (!answer) return STOPPED;
    choice = { all: answer.all, send: tell ? answer.send : choice.send };
  }
  const calendar = item.calendar.id;
  const id = choice.all && series ? series.event.id : item.event.id;
  const held = await event(calendar, id);
  if (!held.ok) return held;
  // One event of a series carries no rule of its own, so its repeat is left out.
  const one = series && !choice.all;
  const fields = one
    ? changes({ ...draft, repeat: "custom" }, { ...was, repeat: "custom" })
    : changes(draft, was, series && draft.repeat !== "none" && retimed(draft, was) ? across(draft, series, placed({ ...item.event, start: item.event.originalStartTime ?? item.event.start }, item.calendar).from) : draft);
  if (guests) Object.assign(fields, invites(draft.guests, held.data.attendees));
  let result = held.data;
  if (Object.keys(fields).length) {
    const got = await change(calendar, id, fields, choice.send);
    if (!got.ok) return got;
    result = got.data;
  }
  if (draft.calendar !== was.calendar) {
    const got = await move(calendar, id, draft.calendar, choice.send);
    if (!got.ok) return { ok: false, message: `The event couldn’t move to the other calendar. Other changes were saved. ${got.message}` };
    return { ok: true, said: `Event saved${sent(choice.send, "Update")}`, event: got.data, calendar: draft.calendar };
  }
  const undo = () => change(calendar, id, before(held.data, fields), false, "Undo a change to an event");
  // A meeting link that was taken off or made can't be put back as it was.
  const back = !choice.send && !("conferenceData" in fields);
  return { ok: true, said: `Event saved${sent(choice.send, "Update")}`, event: result, calendar, ...(back ? { undo } : {}) };
}

/** An event dragged to another time, its length kept. */
export async function dropped(item: Item, to: (was: Draft) => Draft, ask: Asks): Promise<Done> {
  const series = await seriesOf(item);
  if (!series.ok) return series;
  const was = drafted(item, series.data?.event.recurrence ?? item.event.recurrence);
  return changed(item, was, series.data, to(was), null, ask);
}

export async function replied(item: Item, reply: Reply, ask: Asks): Promise<Done> {
  const { recurringEventId, id } = item.event;
  let target = id;
  if (recurringEventId) {
    const choice = await ask({ title: "Reply to repeating event", about: titleOf(item), ok: "Send reply", series: {}, guests: false });
    if (!choice) return STOPPED;
    if (choice.all) target = recurringEventId;
  }
  // The whole guest list is sent back, so it is read first.
  const held = await event(item.calendar.id, target);
  if (!held.ok) return held;
  const attendees = (held.data.attendees ?? []).map((a) => (a.self ? { ...a, responseStatus: reply } : a));
  const got = await change(item.calendar.id, target, invites(attendees.map((a) => a.email), attendees), true, "Reply to an invitation");
  return got.ok ? { ok: true, said: "Reply sent", event: got.data, calendar: item.calendar.id } : got;
}

export async function removed(item: Item, ask: Asks): Promise<Done> {
  const { recurringEventId, id } = item.event;
  const guests = !invited(item.event) && (item.event.attendees?.length ?? 0) > 0;
  const about = `${timeOf(item)}\nThis can’t be undone.`;
  const choice = await ask({ title: `Delete “${titleOf(item)}”?`, about, ok: "Delete", series: recurringEventId ? {} : null, guests });
  if (!choice) return STOPPED;
  const got = await remove(item.calendar.id, choice.all && recurringEventId ? recurringEventId : id, choice.send);
  return got.ok ? { ok: true, said: `Event deleted${sent(choice.send, "Cancellation")}`, event: null, calendar: item.calendar.id } : got;
}
