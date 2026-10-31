// The one line a timer carries besides its label: when the clock fires it, in
// words where the cron line has a plain reading, and what a fire does.
import type { TimerRow } from "@/lib/agent";
import { cronToEnglish } from "@/lib/cron";

/** What a fire does, from the outcome's kind. */
export function firesDoes(kind: string): string {
  return kind === "notify" ? "notifies you" : kind === "action" ? "runs code" : kind === "agent" ? "asks the agent" : `starts a ${kind}`;
}

export function firesWhen(timer: TimerRow): string {
  const cron = timer.config.cron;
  const when = cronToEnglish(cron);
  return `${when === cron ? `at ${cron} (UTC)` : when} · ${firesDoes(timer.config.outcome.kind)}`;
}
