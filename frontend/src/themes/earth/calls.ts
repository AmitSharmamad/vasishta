// The agent's calls as they pass between it and a service: asked, then answered or refused. A call
// may be over in an instant, so each is given the time an eye needs to follow it.
import type { AgentEvent } from "@/lib/agent-stream";
import { argsOf, envelopeOf, pointerOf } from "@/lib/chat-stream";
import { stationFor } from "./house/tools";

export type Call = {
  id: string;
  /** The chat that makes it, by its hash. */
  chat: string;
  /** Where it goes in the universe: a service by name, or one of the agent's own places; null for a tool that only the house has a place for. */
  station: string | null;
  tool: string;
  args: Record<string, unknown>;
  /** What the agent says the call is for. */
  reason: string;
  began: number;
  ended: number | null;
  refused: boolean;
};

/** The agent's own places, by the tools that go there. Every other tool goes nowhere to be shown. */
const OWN: Record<string, string> = {
  web: "Web",
  bash: "Sandbox",
  python: "Sandbox",
  remember: "Memory",
  recall: "Memory",
  revise: "Memory",
  forget: "Memory",
};

export function stationOf(tool: string, args: Record<string, unknown>): string | null {
  return typeof args.service === "string" && args.service ? args.service : (OWN[tool] ?? null);
}

/** The calls after one more event of a chat's turn. */
export function heard(calls: Call[], chat: string, event: AgentEvent, now: number): Call[] {
  if (event.kind === "tool_call") {
    const args = argsOf(event.call);
    const station = stationOf(event.name, args);
    if (!station && !stationFor(event.name, args)) return calls;
    const reason = typeof args.reason === "string" ? args.reason : "";
    return [...calls, { id: event.id, chat, station, tool: event.name, args, reason, began: now, ended: null, refused: false }];
  }
  if (event.kind !== "tool_result") return calls;
  const refused = !envelopeOf(pointerOf(event.result).body).ok;
  return calls.map((call) => (call.id === event.id && call.ended === null ? { ...call, ended: now, refused } : call));
}

/** How long a call takes to get there, how long its answer takes to come back, and how long a refusal stays, in ms. */
const THERE = 1200;
const BACK = 1200;
const REFUSED = 2800;

/** Where a call is: how far along its way from the agent, and whether it is past. */
export type Passing = { along: number; way: "going" | "there" | "coming" | "refused" | "over" };

const eased = (share: number) => share * share * (3 - 2 * share);

export function passingOf({ began, ended, refused }: Call, now: number): Passing {
  const going = Math.min(1, (now - began) / THERE);
  if (going < 1) return { along: eased(going), way: "going" };
  if (ended === null) return { along: 1, way: "there" };
  const turned = now - Math.max(ended, began + THERE);
  if (refused) return { along: 1, way: turned < REFUSED ? "refused" : "over" };
  return turned < BACK ? { along: 1 - eased(turned / BACK), way: "coming" } : { along: 0, way: "over" };
}

export const isOver = (call: Call, now: number) => passingOf(call, now).way === "over";
