// The Clock: every timer the agent scheduled, each the clock fires, one row
// each. Clock is the frontend's word for the timers (the backend's timer rows,
// GET /timers, timer#… pointers, the schedule tool): a filter field in the toolbar, then the list
// (components/vasishta/subscription-list.tsx). The whole state is the URL
// (`?q=&page=`); reads are always fresh, and a failed read shows the error in
// place of the page until the data is back.
import type { Metadata } from "next";
import Link from "next/link";

import { AgentError, listTimers, type TimerRow } from "@/lib/agent";
import { cronToEnglish } from "@/lib/cron";
import { Page, PageBody, PageHeader } from "@/components/app/page";
import { EmptyState, ErrorState } from "@/components/app/empty-state";
import { RetryButton } from "@/components/app/retry-button";
import { ServiceFilter } from "@/components/vasishta/service-filter";
import { Timers } from "@/components/vasishta/subscription-list";

export const metadata: Metadata = {
  title: "Clock · Vasishta",
  description: "Every timer the agent set.",
};

export const dynamic = "force-dynamic";

const BASE = "/clock";

type Ctx = { searchParams: Promise<{ q?: string; page?: string }> };

/** A list href that keeps the filter and swaps the page. */
function href(q: string, page = 1): string {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `${BASE}?${query}` : BASE;
}

/** Every word of the filter must match one of the row's words. */
function matches(words: string[], q: string): boolean {
  if (!q) return true;
  const hay = words.join(" ").toLowerCase();
  return q.toLowerCase().split(/\s+/).every((w) => hay.includes(w));
}

export default async function ClockPage({ searchParams }: Ctx) {
  const { q: rawQ, page: rawPage } = await searchParams;
  const q = (rawQ ?? "").trim();

  let timers: TimerRow[];
  try {
    timers = await listTimers("", 0, 500);
  } catch (error) {
    return (
      <Page>
        <PageHeader title="Clock" />
        <PageBody>
          <ErrorState
            title="Couldn’t load your timers."
            message="The agent’s server didn’t answer. Try again in a moment."
            hint={error instanceof AgentError ? error.message : "the timers are unreachable"}
            action={<RetryButton />}
          />
        </PageBody>
      </Page>
    );
  }

  const rows = timers
    .filter((t) => matches([t.label, t.state, t.config.cron, cronToEnglish(t.config.cron), t.config.outcome.kind], q))
    .sort((a, b) => a.label.localeCompare(b.label));

  return (
    <Page>
      <PageHeader
        title="Clock"
        toolbar={<ServiceFilter key={q} initial={q} base={BASE} keep={{}} label="Filter timers" placeholder="Filter timers" className="w-full" />}
      />
      <PageBody>
        {rows.length === 0 ? (
          q ? (
            <EmptyState
              title={`No timers match “${q}”`}
              action={
                <Link href={href("")} className="text-sm text-foreground hover:underline">
                  Clear filter
                </Link>
              }
            />
          ) : (
            <EmptyState title="No timers yet" description="Ask the agent to schedule something." />
          )
        ) : (
          <Timers rows={rows} rawPage={rawPage} pageHref={(p) => href(q, p)} />
        )}
      </PageBody>
    </Page>
  );
}
