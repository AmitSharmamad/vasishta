// One timer: its fires, newest first, one row each, the rows shared with a
// webhook's page. A server leaf over GET /timers/{id}/events. It lives in the
// Clock, the frontend's word for the timers.
import type { Metadata } from "next";
import Link from "next/link";

import { AgentError, listNotifications, listTimerEvents, listTimers, type TimerRow } from "@/lib/agent";
import { Page, PageBody, PageHeader } from "@/components/app/page";
import { EmptyState, ErrorState } from "@/components/app/empty-state";
import { RetryButton } from "@/components/app/retry-button";
import { RowList } from "@/components/app/row-list";
import { EventFold } from "@/components/vasishta/event-fold";
import { TimerActions } from "@/components/vasishta/timer-actions";
import { firesWhen } from "@/components/vasishta/timer-line";

export const metadata: Metadata = {
  title: "Timer · Vasishta",
  description: "Every run of this timer, newest first.",
};

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** A breadcrumb back to the timers, the timer's name, its line and actions. */
function TimerHeader({ label, description, actions }: { label: string; description?: string; actions?: React.ReactNode }) {
  return (
    <PageHeader
      back={{ href: "/clock", label: "Clock" }}
      title={label}
      meta={description}
      actions={actions}
    />
  );
}

export default async function TimerPage({ params }: Ctx) {
  const { id } = await params;
  let events: Awaited<ReturnType<typeof listTimerEvents>> | null = null;
  let note: string | null = null;
  try {
    events = await listTimerEvents(id);
  } catch (error) {
    note = error instanceof AgentError ? error.message : "the runs are unreachable";
  }

  // The header's name, line and actions, and what each fire told the user.
  // Without them the page has nothing to name, so a failed read is the page's
  // error until the data is back.
  let timer: TimerRow | null;
  const told = new Map<string, string>();
  try {
    const [timers, notifications] = await Promise.all([listTimers("", 0, 500), listNotifications("all")]);
    timer = timers.find((t) => t.id === id) ?? null;
    for (const n of notifications) told.set(n.event_id, n.message);
  } catch (error) {
    return (
      <Page>
        <TimerHeader label="Timer" />
        <PageBody>
          <ErrorState
            title="Couldn’t load this timer."
            message="The agent’s server didn’t answer. Try again in a moment."
            hint={error instanceof AgentError ? error.message : "the timer is unreachable"}
            action={<RetryButton />}
          />
        </PageBody>
      </Page>
    );
  }

  if (!timer) {
    return (
      <Page>
        <TimerHeader label="Timer" />
        <PageBody>
          <EmptyState
            title="This timer doesn’t exist"
            action={
              <Link href="/clock" className="text-sm text-foreground hover:underline">
                Back to timers
              </Link>
            }
          />
        </PageBody>
      </Page>
    );
  }

  return (
    <Page>
      <TimerHeader
        label={timer.label}
        description={[firesWhen(timer), events && `${events.length} ${events.length === 1 ? "run" : "runs"}`]
          .filter(Boolean)
          .join(" · ")}
        actions={<TimerActions id={timer.id} label={timer.label} state={timer.state} />}
      />
      <PageBody>
        {note !== null && (
          <ErrorState
            title="Couldn’t load the runs."
            message="The agent’s server didn’t answer. Try again in a moment."
            hint={note}
            action={<RetryButton />}
          />
        )}
        {events !== null && events.length === 0 && note === null && <EmptyState title="No runs yet" />}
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
