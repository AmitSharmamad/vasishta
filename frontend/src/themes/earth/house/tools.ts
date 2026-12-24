// The place of the house where each tool's work is done.
import type { Station } from "./plan";

const PLACES: Record<string, Station> = {
  search: "cabinet", fetch: "cabinet",
  rest: "phone", graphql: "phone", grpc: "phone", web: "globe",
  remember: "wall", recall: "wall", revise: "wall", forget: "wall",
  schedule: "clock", scheduled: "clock", unschedule: "clock", webhook: "bell",
  python: "bench", bash: "bench",
  open: "desk", see: "desk", mouse: "desk", keyboard: "desk", close: "desk",
  install: "shelf", update: "shelf", uninstall: "shelf",
};

/** The place of a tool; one that asks a service without a place of its own does it by telephone. */
export function stationFor(tool: string, args: Record<string, unknown>): Station | null {
  return PLACES[tool] ?? (typeof args.service === "string" && args.service ? "phone" : null);
}
