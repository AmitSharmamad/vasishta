// One vocabulary for state colour. Every state word the agent or a page
// speaks maps to one of six tones, and a tone to one colour (globals.css:
// --color-success/warning/danger/paused/info, neutral = faint). A page never
// picks a colour for a state; it names the state, and this table answers.
//
//   success  healthy, live, done            green
//   warning  needs someone to act           orange
//   danger   failed, refused, an error      red
//   paused   parked, waiting on a person    violet
//   info     in flight, working, a note     blue
//   neutral  off, queued, revoked — quiet   grey

export type Tone = "success" | "warning" | "danger" | "paused" | "info" | "neutral";

const STATE_TONES: Record<string, Tone> = {
  // success
  live: "success", ok: "success", ready: "success", done: "success", settled: "success", on: "success",
  resolved: "success", answered: "success", configured: "success", connected: "success", passed: "success",
  verbatim: "success", healthy: "success", enforce: "success", allowed: "success",
  // warning — someone has to act
  configure: "warning", staged: "warning", pending_handshake: "warning", approved: "warning", tainted: "warning", stale: "warning",
  warn: "warning", warning: "warning", expiring: "warning",
  // danger
  error: "danger", failed: "danger", rejected: "danger", timeout: "danger", refused: "danger", degraded: "danger",
  denied: "danger", invalid: "danger",
  // paused — waiting on a person
  parked: "paused", authenticate: "paused", escalated: "paused", waiting: "paused", asking: "paused",
  // info — in flight
  inflight: "info", running: "info", working: "info", busy: "info", warming: "info", info: "info", folded: "info",
  starting: "info", syncing: "info",
  // neutral — quiet on purpose
  queued: "neutral", pending: "neutral", off: "neutral", stopped: "neutral", idle: "neutral", open: "neutral", revoked: "neutral",
  disabled: "neutral", gone: "neutral", quiet: "neutral", dismissed: "neutral", cancelled: "neutral",
};

/** A state word's tone. `degraded: …` and other prefixed words read by their head. */
export function toneOf(state: string): Tone {
  const word = state.toLowerCase().trim();
  return STATE_TONES[word] ?? STATE_TONES[word.split(/[\s:(—-]/)[0] ?? ""] ?? "neutral";
}

/** A state as the words a list says for it, where the bare word would not do:
 *  a state that needs the person says what to do. Any other word is shown as
 *  itself, in sentence case. */
const STATE_WORDS: Record<string, string> = {
  pending_handshake: "Waiting to connect",
  failed: "Failed, check it",
  error: "Failed, check it",
};

export function stateWord(state: string): string {
  const word = state.toLowerCase().trim();
  if (STATE_WORDS[word]) return STATE_WORDS[word];
  const plain = word.replace(/_/g, " ");
  return plain.charAt(0).toUpperCase() + plain.slice(1);
}

/** Whether a state needs the person: it is said in words, never an icon alone. */
export function needsYou(state: string): boolean {
  const tone = toneOf(state);
  return tone === "warning" || tone === "danger";
}

/** A tone as text ink. */
export const TONE_TEXT: Record<Tone, string> = {
  success: "text-success",
  warning: "text-warning",
  danger: "text-danger",
  paused: "text-paused",
  info: "text-info",
  neutral: "text-faint",
};

/** A tone as a fill (a dot, a bar). */
export const TONE_FILL: Record<Tone, string> = {
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
  paused: "bg-paused",
  info: "bg-info",
  neutral: "bg-faint",
};

/** How full the model's window is, as a tone: quiet under four fifths (where
 *  the kernel's fill notice starts), warning to nine tenths, danger past it. */
export function windowTone(share: number): "success" | "warning" | "danger" {
  return share < 0.8 ? "success" : share < 0.9 ? "warning" : "danger";
}
