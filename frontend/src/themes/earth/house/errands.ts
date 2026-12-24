// What a call looks like in the house: each tool has its place there, and nothing moves without a call.
import type { SceneChat } from "../../scene";
import { isOver, passingOf, type Call } from "../calls";
import { boxAt, HOVERS, keysAt, type Spot, type Station } from "./plan";
import { stationFor } from "./tools";

export type State = "works" | "waits" | "refused";

/** What one chat's light is doing: where, how it looks, and the words beside it. */
export type Errand = {
  /** Null when something waits for you, and only its desktop says so. */
  chat: string | null;
  station: Station;
  at: Spot;
  state: State;
  /** The service's box on the shelf, while it is asked; and the screen whose keys go down. */
  box: number | null;
  screen: number | null;
  /** Whether the place moves: the call is there, and was not refused. */
  busy: boolean;
  reason: string;
  /** The call in short, and how it ended. */
  call: string;
};

/** What the errand needs to know of the house now. */
export type Standing = {
  /** The screen that shows a chat's own desktop, or null. */
  screenOf: (chat: string) => number | null;
  /** The box of a service on the shelf, or null. */
  boxOf: (service: string) => number | null;
  waits: (call: Call) => boolean;
  /** The chats whose turn runs. */
  running: Pick<SceneChat, "hash" | "asked" | "doing">[];
  /** Whether any desktop waits for you. */
  waiting: boolean;
};

function hoverOf(station: Station, call: Call, { screenOf, boxOf }: Standing): Spot {
  if (station === "desk") return keysAt(screenOf(call.chat) ?? 0);
  if (station === "shelf") return boxAt(boxOf(String(call.args.service ?? call.args.name ?? "")) ?? 22);
  return HOVERS[station];
}

/** The tool, and the service it is for. */
const shortOf = ({ tool, args }: Call) => [tool, args.service].filter((one) => typeof one === "string" && one).join(" ");

export function errandOf(call: Call, standing: Standing, now: number): Errand {
  const station = stationFor(call.tool, call.args) ?? "rest";
  const { way } = passingOf(call, now);
  const state = standing.waits(call) ? "waits" : way === "refused" ? "refused" : "works";
  return {
    chat: call.chat,
    station,
    at: hoverOf(station, call, standing),
    state,
    box: typeof call.args.service === "string" ? standing.boxOf(call.args.service) : null,
    screen: station === "desk" ? standing.screenOf(call.chat) : null,
    busy: state === "works" && way !== "over",
    reason: call.reason,
    call: state === "refused" ? `${shortOf(call)} · refused` : shortOf(call),
  };
}

/** Something waits for you, and its call is not known any more: Vasishta waits by the letter on the table. */
const AT_TABLE: Errand = { chat: null, station: "table", at: HOVERS.table, state: "waits", box: null, screen: null, busy: false, reason: "", call: "" };

/** Between two calls a chat thinks: its light is at its place by the desk, with what you asked. */
const thought = (hash: string, asked: string): Errand => ({ chat: hash, station: "rest", at: HOVERS.rest, state: "works", box: null, screen: null, busy: false, reason: asked, call: "Thinking" });

/** What each light is at: the newest call of its chat that is not over, or its thinking. The chat that
 *  began first is in front, and what waits for you comes before all of them. */
export function errandsOf(calls: Call[], standing: Standing, now: number): Errand[] {
  const newest = new Map<string, Call>();
  for (const call of calls) if (!isOver(call, now)) newest.set(call.chat, call);
  const asked = new Map(standing.running.flatMap(({ hash, asked, doing }) => (doing === "working" ? [[hash, asked] as const] : [])));
  const errands = [...new Set([...asked.keys(), ...newest.keys()])].map((chat) => {
    const call = newest.get(chat);
    return call ? errandOf(call, standing, now) : thought(chat, asked.get(chat)!);
  });
  return standing.waiting && !errands.some(({ state }) => state === "waits") ? [AT_TABLE, ...errands] : errands;
}
