"use client";

// The browser half of the OAuth sign-in: open the vendor's page in a new tab,
// then poll where the service stands until the token lands and the gate flips
// to `ready`. The tab lands on the agent's own callback (which stores the
// token) — this panel never sees the code, only the gate turning green, at
// which point it re-reads the server leaf and tells its host, if any.
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icons } from "@/lib/icons";
import { Working } from "@/components/motion";
import { toast } from "sonner";
import { PageSection } from "@/components/app/page";
import { Panel } from "@/components/app/panel";
import { Button } from "@/components/ui/button";
import { GateBadge } from "@/components/vasishta/gate-badge";

const POLL_MS = 1600;
const GIVE_UP_MS = 4 * 60_000; // stop polling after a few minutes of silence

export function AuthenticatePanel({
  slug,
  initialGate,
  embedded = false,
  onSignedIn,
}: {
  slug: string;
  initialGate: string;
  /** Inside another surface (the chat's sign-in card): the controls alone, no section frame. */
  embedded?: boolean;
  /** Once the token has landed on the server, beside the leaf's re-read. */
  onSignedIn?: () => void;
}) {
  const router = useRouter();
  const [gate, setGate] = useState(initialGate);
  const [polling, setPolling] = useState(false);
  const [note, setNote] = useState("");
  const startedAt = useRef(0);

  useEffect(() => {
    if (!polling) return;
    let alive = true;
    const tick = async () => {
      if (!alive) return;
      if (performance.now() - startedAt.current > GIVE_UP_MS) {
        setPolling(false);
        setNote("Still not signed in. Try again.");
        toast.error("Sign-in timed out", {
          description: "Sign in again to retry.",
        });
        return;
      }
      try {
        const res = await fetch(`/api/agent/services/${encodeURIComponent(slug)}`, {
          cache: "no-store",
        });
        const body = await res.json().catch(() => ({}));
        if (!alive) return;
        if (res.ok && typeof body.gate === "string") {
          setGate(body.gate);
          if (body.gate === "ready") {
            setPolling(false);
            setNote("Signed in. You’re connected.");
            toast.success(`${slug} connected`, { description: "Signed in. The agent can use it now." });
            router.refresh();
            onSignedIn?.();
            return;
          }
        }
      } catch {
        /* transient — keep polling */
      }
      if (alive) timer = setTimeout(tick, POLL_MS);
    };
    let timer = setTimeout(tick, POLL_MS);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [polling, slug, router, onSignedIn]);

  const ready = gate === "ready";

  const open = () => {
    window.open(`/api/agent/oauth/${encodeURIComponent(slug)}`, "_blank", "noopener");
    // Signed in already, the gate says ready whether or not this sign-in finishes, so there is nothing to wait for.
    if (ready) return setNote("Finish signing in in the new tab.");
    startedAt.current = performance.now();
    setNote("Approve the sign-in in the new tab…");
    setPolling(true);
  };

  const body = (
    <div className="grid max-w-xl gap-3">
      <GateBadge gate={gate} />
      <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
        {note ||
          "Sign in with the vendor in a new tab. This updates when you’re done."}
      </p>
      <div>
        <Button type="button" onClick={open} disabled={polling}>
          {polling ? <Working className="motion-safe:" /> : <Icons.External />}
          {ready ? "Sign in again" : polling ? "Waiting for sign-in…" : "Sign in"}
        </Button>
      </div>
    </div>
  );
  if (embedded) return body;
  return (
    <PageSection title="Sign in">
      <Panel>{body}</Panel>
    </PageSection>
  );
}
