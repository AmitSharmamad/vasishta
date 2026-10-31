// One webhook: its events, newest first, one row each, the rows shared with a
// timer's page. A server leaf over GET /webhooks/{id}/events.
import type { Metadata } from "next";
import Link from "next/link";

import {
  AgentError,
  listNotifications,
  listServices,
  listWebhookEvents,
  listWebhooks,
  type EventRow,
  type WebhookRow,
} from "@/lib/agent";
import { Page, PageBody } from "@/components/app/page";
import { EmptyState, ErrorState } from "@/components/app/empty-state";
import { RetryButton } from "@/components/app/retry-button";
import { RowList } from "@/components/app/row-list";
import { EventFold } from "@/components/vasishta/event-fold";
import { firesIt, SubscriptionHeader } from "@/components/vasishta/subscription-header";

export const metadata: Metadata = {
  title: "Subscription · Vasishta",
  description: "Every event this webhook received, newest first.",
};

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export default async function SubscriptionPage({ params }: Ctx) {
  const { id } = await params;
  let events: EventRow[] | null = null;
  let note: string | null = null;
  try {
    events = await listWebhookEvents(id);
  } catch (error) {
    note = error instanceof AgentError ? error.message : "the events are unreachable";
  }

  // The header's name, line and action, and what each event told the user.
  // Without them the page has nothing to name, so a failed read is the page's
  // error until the data is back.
  let hook: WebhookRow | null;
  let service: string | null;
  const told = new Map<string, string>();
  try {
    const [hooks, services, notifications] = await Promise.all([
      listWebhooks(),
      listServices("", 0, 500),
      listNotifications("all"),
    ]);
    hook = hooks.find((h) => h.id === id) ?? null;
    service = hook ? (services.services.find((s) => s.id === hook?.service_id)?.name ?? null) : null;
    for (const n of notifications) told.set(n.event_id, n.message);
  } catch (error) {
    return (
      <Page>
        <SubscriptionHeader label="Webhook" hook={null} service={null} />
        <PageBody>
          <ErrorState
            title="Couldn’t load this webhook."
            message="The agent’s server didn’t answer. Try again in a moment."
            hint={error instanceof AgentError ? error.message : "the webhook is unreachable"}
            action={<RetryButton />}
          />
        </PageBody>
      </Page>
    );
  }

  if (!hook) {
    return (
      <Page>
        <SubscriptionHeader label="Webhook" hook={null} service={null} />
        <PageBody>
          <EmptyState
            title="This webhook doesn’t exist"
            action={
              <Link href="/admin/subscriptions" className="text-sm text-foreground hover:underline">
                Back to subscriptions
              </Link>
            }
          />
        </PageBody>
      </Page>
    );
  }

  return (
    <Page>
      <SubscriptionHeader
        label={hook.label}
        hook={hook}
        service={service}
        description={[firesIt(hook, service), events && `${events.length} ${events.length === 1 ? "event" : "events"}`]
          .filter(Boolean)
          .join(" · ")}
      />
      <PageBody>
        {note !== null && (
          <ErrorState
            title="Couldn’t load the events."
            message="The agent’s server didn’t answer. Try again in a moment."
            hint={note}
            action={<RetryButton />}
          />
        )}
        {events !== null && events.length === 0 && note === null && <EmptyState title="No events yet" />}
        {events !== null && events.length > 0 && (
          <RowList>
            {events.map((row, i) => (
              <EventFold key={row.id} row={row} told={told.get(row.id) ?? null} open={i === 0} />
            ))}
          </RowList>
        )}
      </PageBody>
    </Page>
  );
}
