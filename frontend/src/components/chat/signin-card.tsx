"use client";

// The sign-in pause: the world refused a call for want of a credential and the
// server holds it until the user acts here. The refusal names what is short,
// so the card shows the one fix: the connect form (how the service is proven,
// its credential, an OAuth app) or the browser sign-in. A fix that completes
// the connection resumes the turn by itself and the same call runs again; a
// registration that still needs the sign-in keeps the card open on that step.
// Cancel answers the call as not run and the model goes on. Decided, or behind
// a newer turn, it settles to one line.
import { useCallback, useEffect, useId, useState, type ReactNode } from "react";
import { Mark } from "@/lib/marks";
import { Working } from "@/components/motion";
import { Button } from "@/components/ui/button";
import type { Entry, SignInRefusal } from "@/lib/chat-stream";
import { AuthenticatePanel } from "@/components/vasishta/authenticate-panel";
import { ConnectForm, type Scheme } from "@/components/vasishta/connect-form";
import { Settled, WaitCard } from "./wait-card";

type Held = Extract<Entry, { kind: "signin" }>;

/** Where the service stands, as the console's own proxy reports it. */
type Standing = {
  gate: string;
  auth: string | null;
  registered: boolean;
  credential: "missing" | "held" | "expired";
  expires_at: string | null;
};

const SENTENCE: Record<SignInRefusal, string> = {
  auth_missing:
    "is not set up yet — say how it is proven, and the call runs again",
  credential_missing: "needs a credential before this call can run",
  sign_in_required: "needs you to sign in before this call can run",
  credential_expired: "needs you to sign in again — its credential expired",
  credential_rejected: "rejected its credential — enter it again",
};

async function readStanding(service: string): Promise<Standing> {
  const res = await fetch(
    `/api/agent/services/${encodeURIComponent(service)}`,
    { cache: "no-store" },
  );
  if (!res.ok)
    throw new Error(`the service could not be read (HTTP ${res.status})`);
  return res.json();
}

/** The services this one may be proven as: a registered app or a credential on the row. */
async function readOthers(service: string): Promise<string[]> {
  const res = await fetch("/api/agent/services", { cache: "no-store" });
  if (!res.ok) return [];
  const rows: { name: string; shareable: boolean }[] = await res.json();
  return rows.filter((row) => row.name !== service && row.shareable).map((row) => row.name);
}

async function readScheme(service: string): Promise<Scheme | null> {
  const res = await fetch(
    `/api/agent/services/${encodeURIComponent(service)}/auth`,
    { cache: "no-store" },
  );
  if (res.status === 404) return null;
  if (!res.ok)
    throw new Error(`the scheme could not be read (HTTP ${res.status})`);
  return res.json();
}

export function SignInCard({
  entry,
  isLast,
  busy,
  onDecide,
  frame,
}: {
  entry: Held;
  isLast: boolean;
  busy: boolean;
  /** Connected, so the server runs the call again; or not, so it is answered as not run. */
  onDecide: (connected: boolean) => void;
  /** Draws the parts in another frame (the desktop's dialog); the chat's WaitCard by default. */
  frame?: (parts: { sentence: string; actions: ReactNode; body: ReactNode }) => ReactNode;
}) {
  const live = isLast && entry.decided === undefined && !busy;
  const formId = useId();
  const [saving, setSaving] = useState(false);
  const [standing, setStanding] = useState<Standing | null>(null);
  const [scheme, setScheme] = useState<Scheme | null>(null);
  const [others, setOthers] = useState<string[]>([]);
  const [failure, setFailure] = useState<string | null>(null);

  /** The service's standing and scheme, read when the card goes live and after a save. */
  const read = useCallback(
    () =>
      Promise.all([
        readStanding(entry.service),
        readScheme(entry.service),
        readOthers(entry.service),
      ]).then(
        ([where, how, shared]) => {
          setStanding(where);
          setScheme(how);
          setOthers(shared);
          setFailure(null);
          return where;
        },
        (error: unknown) => {
          setFailure(
            error instanceof Error
              ? error.message
              : "the service could not be read",
          );
          return null;
        },
      ),
    [entry.service],
  );

  useEffect(() => {
    if (!live) return;
    void read();
  }, [live, read]);

  if (entry.decided === "connected") {
    return busy && isLast ? (
      <Settled tone="working" meta="the call runs again">
        You connected <span className="font-mono">{entry.service}</span>
      </Settled>
    ) : (
      <Settled meta="the call ran again">
        You connected <span className="font-mono">{entry.service}</span>
      </Settled>
    );
  }
  if (entry.decided === "cancelled" || !isLast) {
    return (
      <Settled
        tone="declined"
        meta={entry.decided ? "the call was skipped" : undefined}
      >
        <span className="font-mono">{entry.service}</span>{" "}
        <span className="text-muted-foreground">
          {entry.decided ? "not connected" : "left as it was"}
        </span>
      </Settled>
    );
  }

  // A save that completes the connection resumes the turn; one that leaves the
  // sign-in owed (an OAuth app just registered) keeps the card on that step.
  const saved = () =>
    read().then((where) => {
      if (where?.credential === "held") onDecide(true);
    });
  const signIn =
    standing?.auth === "oauth" &&
    standing.registered &&
    entry.refusal !== "auth_missing";

  const actions = (
    <>
      <Button
        size="sm"
        variant="ghost"
        onClick={() => onDecide(false)}
        disabled={busy || saving}
      >
        Cancel
      </Button>
      {standing !== null && !failure && !signIn ? (
        <Button
          size="sm"
          type="submit"
          form={formId}
          disabled={busy || saving}
        >
          {saving ? "Connecting…" : "Connect"}
        </Button>
      ) : null}
    </>
  );
  const body = (
    <>
      {failure ? (
        <p className="text-ui text-danger">{failure}</p>
      ) : standing === null ? (
        <p className="flex items-center gap-2 text-ui text-muted-foreground">
          <Working className="size-3.5" />
          Reading the service…
        </p>
      ) : signIn ? (
        <AuthenticatePanel
          slug={entry.service}
          initialGate={standing.gate}
          embedded
          onSignedIn={() => onDecide(true)}
        />
      ) : (
        <ConnectForm
          name={entry.service}
          scheme={scheme}
          registered={standing.registered}
          credential={standing.credential}
          expiresAt={standing.expires_at}
          others={others}
          embedded
          formId={formId}
          onBusy={setSaving}
          onSaved={() => void saved()}
        />
      )}
    </>
  );
  if (frame) return frame({ sentence: SENTENCE[entry.refusal], actions, body });
  return (
    <WaitCard
      glyph={<Mark slug={entry.service} className="size-3.5" />}
      who={entry.service}
      sentence={SENTENCE[entry.refusal]}
      actions={actions}
    >
      {body}
    </WaitCard>
  );
}
