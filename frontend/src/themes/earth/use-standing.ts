// What stands outside the desktop, worked out from what the desktop says and what the server knows:
// the days, the services, the chats that used one, and the threads between them.
import { useMemo, useState } from "react";
import type { SceneProps } from "../scene";
import type { Call } from "./calls";
import { daysOf, joinsOf, usersOf } from "./days";
import { AGENT, CARD, cardKey, deskKey, stationKey, usedKey, type Size } from "./places";
import { stationsOf, useStory } from "./story";
import type { Found } from "./together";
import { useCalls } from "./use-calls";
import { screensOf } from "./house/plan";
import { toldOf, type View } from "./views";
import { homeNow } from "./where";
import type { Wire } from "./wires";

/** The most chats a service shows that used it. */
export const USERS = 4;
/** The threads between two days, told apart by their colours. */
const JOINED = ["#8fb1ea", "#d79bb4", "#86c4a6", "#c3a6e8", "#d8b38c", "#7fbcc9"];

type Given = Pick<SceneProps, "spaces" | "space" | "running" | "chats">;

/** What the server knows, and what the agent does now. */
export function useKnown(view: View, { running, chats: first }: Given) {
  const out = view.at !== "desktop";
  const story = useStory(first, out);
  const calls = useCalls(running.map(({ hash }) => hash), out);
  const [now] = useState(() => new Date());
  // The service last gone into keeps its cards on the page, so they leave as they came.
  const [service, setService] = useState<string | null>(null);
  if (view.at === "service" && view.name !== service) setService(view.name);
  const days = useMemo(() => daysOf(story.chats, now), [story.chats, now]);
  const calling = useMemo(() => [...new Set(calls.flatMap(({ station }) => station ?? []))], [calls]);
  const stations = useMemo(() => stationsOf(calling, story), [calling, story]);
  const shelf = useMemo(() => stationsOf([], story), [story]);
  const memories = useMemo(() => story.memories.map(({ body }) => body), [story.memories]);
  const users = useMemo(() => (service ? usersOf(service, story.chats, story.journey.cited) : []), [service, story]);
  return { ...story, memories, shelf, calls, now, service, days, stations, users };
}
export type Known = ReturnType<typeof useKnown>;

/** Whether a call waits on the user: asked, not answered, in a chat that waits. */
export const waitsIn = (running: SceneProps["running"]) => (call: Call) => call.ended === null && running.some(({ hash, doing }) => hash === call.chat && doing === "waiting");

/** The threads: each call on its way, two chats of different days that rest on each other, and a chat and what it used. */
function wiresOf({ calls, days, journey, users }: Known, waits: (call: Call) => boolean): Wire[] {
  const still = { call: null, waiting: false };
  const asked = calls.flatMap((call): Wire[] => (call.station ? [{ key: call.id, from: AGENT, to: stationKey(call.station), kind: "call", call, waiting: waits(call), colour: "" }] : []));
  const joined = joinsOf(days, journey).map(({ from, to }, n): Wire => ({ key: `${from} ${to}`, from: cardKey(from), to: cardKey(to), kind: "join", colour: JOINED[n % JOINED.length]!, ...still }));
  const beside = users.slice(0, USERS).map(({ chat }): Wire => ({ key: `used ${chat.id}`, from: cardKey(chat.id), to: usedKey(chat.id), kind: "beside", colour: JOINED[0]!, ...still }));
  return [...asked, ...joined, ...beside];
}

/** What the flight is told for this view (flight.ts). */
export function useTold(view: View, size: Size, known: Known, front: Found[] | null, { spaces, space, running }: Given) {
  const [home] = useState(() => homeNow(new Date()));
  return useMemo(() => {
    const alone = running.filter(({ windowed }) => !windowed);
    return toldOf(view, {
      size,
      space,
      screens: screensOf(spaces, space),
      stations: known.stations,
      desks: [...spaces.map(({ n }) => ({ key: deskKey(n), size })), ...alone.map(({ hash }) => ({ key: cardKey(hash), size: CARD }))],
      days: known.days.map(({ name, chats }) => ({ name, cards: chats.map(({ id }) => id) })),
      users: known.users.slice(0, USERS).map(({ chat }) => chat.id),
      front: front?.map(({ id }) => id) ?? null,
      home,
      wires: wiresOf(known, waitsIn(running)),
    });
  }, [view, size, known, front, spaces, space, running, home]);
}
