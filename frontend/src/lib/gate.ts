// The server's four-state auth gate, given a face in
// the Services vocabulary: a service is *installed* (in the catalog) and then
// *connected* (it has a credential). One source of truth for the glyph, the
// plain word, the line under it, the filter it falls under and the one action
// that moves it on — shared by the Services list, its side panel and the
// chat's gate card.
//
// `configure` precedes `authenticate`: you cannot sign in to an app that was
// never registered. Kept free of `server-only` so a client form can read it too.

export type Gate = "open" | "configure" | "authenticate" | "ready";

export type GateFace = {
  glyph: string;
  /** A Vasishta text-* token, so the glyph catches the right ink. */
  tone: string;
  /** The plain word a row shows. */
  label: string;
  blurb: string;
  /** The one step that moves it on, or null when nothing is owed. */
  action: "Connect" | "Sign in" | null;
  /** The Services filter it falls under. */
  group: "connected" | "needs" | "open";
};

export const GATE: Record<Gate, GateFace> = {
  open: {
    glyph: "·",
    tone: "text-faint",
    label: "No sign-in needed",
    blurb: "No credential needed. The agent can use it now.",
    action: null,
    group: "open",
  },
  configure: {
    glyph: "○",
    tone: "text-warning",
    label: "Not connected",
    blurb: "Add a credential so the agent can use it.",
    action: "Connect",
    group: "needs",
  },
  authenticate: {
    glyph: "◐",
    tone: "text-paused",
    label: "Sign-in needed",
    blurb: "Sign in through your browser to finish connecting.",
    action: "Sign in",
    group: "needs",
  },
  ready: {
    glyph: "●",
    tone: "text-success",
    label: "Connected",
    blurb: "The agent can use it.",
    action: null,
    group: "connected",
  },
};

/** The gate, read off where the agent's server says a service stands: no api
 *  scheme or a public one needs nothing; an oauth app not yet registered is
 *  configured first; a credential held is ready; otherwise the one step owed
 *  is the sign-in (oauth) or the credential (every other scheme). */
export function gateOfStanding(standing: {
  auth: string | null;
  registered: boolean;
  credential: "missing" | "held" | "expired";
}): Gate {
  if (standing.auth === null || standing.auth === "public") return "open";
  if (standing.auth === "oauth" && !standing.registered) return "configure";
  if (standing.credential === "held") return "ready";
  return standing.auth === "oauth" ? "authenticate" : "configure";
}

/** A service another may be proven as: its OAuth app is registered, so a sign-in on
 *  either serves both, or a credential of any other kind is on it. A public or
 *  schemeless service has nothing to share. */
export function shareable(standing: {
  auth: string | null;
  registered: boolean;
  credential: "missing" | "held" | "expired";
}): boolean {
  if (standing.auth === null || standing.auth === "public") return false;
  if (standing.auth === "oauth") return standing.registered;
  return standing.credential !== "missing";
}

/** Any unknown gate reads as `configure` — the server's own fallthrough. */
export function gateOf(gate: string): Gate {
  return gate in GATE ? (gate as Gate) : "configure";
}

export function gateFace(gate: string): GateFace {
  return GATE[gateOf(gate)];
}

/** Where a service is dealt with: its panel beside its folder in Applications
 *  (`error` carries a failed sign-in back to it). */
export function serviceHref(slug: string, error?: string): string {
  const params = new URLSearchParams({ open: slug });
  if (error) params.set("error", error);
  return `/applications?${params.toString()}`;
}
