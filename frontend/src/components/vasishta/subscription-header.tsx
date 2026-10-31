// The header a webhook's page wears: a link back to the list, the
// webhook glyph and label, what fires it under them, and its one action on
// the right.

import type { WebhookRow } from "@/lib/agent";
import { PageHeader } from "@/components/app/page";
import { SubscriptionActions } from "@/components/vasishta/subscription-actions";

/** The one line a row carries besides its name: the service it listens to and what an event does. */
export function firesIt(hook: WebhookRow, service: string | null): string {
  const outcome = hook.config.outcome.kind;
  const does = outcome === "notify" ? "notifies you" : outcome === "action" ? "runs code" : outcome === "agent" ? "asks the agent" : `starts a ${outcome}`;
  return service ? `${service} · ${does}` : does;
}

export function SubscriptionHeader({
  label,
  hook,
  service,
  description,
}: {
  label: string;
  /** The row, when it could be read — it supplies the line and the action. */
  hook: WebhookRow | null;
  /** The service's name, when known. */
  service: string | null;
  /** Overrides the "what fires it" line. */
  description?: React.ReactNode;
}) {
  return (
    <PageHeader
      back={{ href: "/admin/subscriptions", label: "Subscriptions" }}
      title={label}
      meta={description ?? (hook ? firesIt(hook, service) : undefined)}
      actions={hook ? <SubscriptionActions id={hook.id} label={hook.label} state={hook.state} /> : undefined}
    />
  );
}
