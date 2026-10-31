// The subscriptions leaf — the standing triggers: the webhooks the agent
// registered, each something arrives through, and the timers it scheduled,
// each the clock fires — one tab per kind: the tabs, then a filter field in
// the toolbar, then the list (components/vasishta/subscription-list.tsx, the
// Hybrid one: icons in named columns for what repeats, words for what is the
// trigger's own and for a state that needs you). The whole state is the URL
// (`?kind=&q=&page=`); reads are always fresh, and a failed read shows the
// error in place of the page until the data is back.
import type { Metadata } from "next";
import Link from "next/link";

import { AgentError, listServices, listTimers, listWebhooks, type TimerRow, type WebhookRow } from "@/lib/agent";
import { cronToEnglish } from "@/lib/cron";
import { Page, PageBody, PageHeader } from "@/components/app/page";
import { EmptyState, ErrorState } from "@/components/app/empty-state";
import { RetryButton } from "@/components/app/retry-button";
import { ServiceFilter } from "@/components/vasishta/service-filter";
import { Timers, Webhooks } from "@/components/vasishta/subscription-list";
import { SubscriptionTabs, type Kind } from "@/components/vasishta/subscription-tabs";

export const metadata: Metadata = {
  title: "Subscriptions · Vasishta",
  description: "Every webhook the agent listens on and every timer it set.",
};

export const dynamic = "force-dynamic";

const BASE = "/admin/subscriptions";

type Ctx = { searchParams: Promise<{ kind?: string; q?: string; page?: string }> };

/** A list href that keeps the kind and the filter and swaps the page. */
function href(kind: Kind, q: string, page = 1): string {
  const params = new URLSearchParams();
  if (kind !== "webhooks") params.set("kind", kind);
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


export default async function SubscriptionsPage({ searchParams }: Ctx) {
  const { kind: rawKind, q: rawQ, page: rawPage } = await searchParams;
  const kind: Kind = rawKind === "timers" ? "timers" : "webhooks";
  const q = (rawQ ?? "").trim();

  let hooks: WebhookRow[];
  let timers: TimerRow[];
  const names = new Map<string, string>();
  try {
    const [rows, clocks, services] = await Promise.all([listWebhooks(), listTimers("", 0, 500), listServices("", 0, 500)]);
    hooks = rows;
    timers = clocks;
    for (const s of services.services) names.set(s.id, s.name);
  } catch (error) {
    return (
      <Page>
        <PageHeader title="Subscriptions" />
        <PageBody>
          <ErrorState
            title="Couldn’t load your subscriptions."
            message="The agent’s server didn’t answer. Try again in a moment."
            hint={error instanceof AgentError ? error.message : "the subscriptions are unreachable"}
            action={<RetryButton />}
          />
        </PageBody>
      </Page>
    );
  }

  const hookRows = hooks
    .filter((h) => matches([h.label, names.get(h.service_id) ?? "", h.state, h.config.outcome.kind], q))
    .sort((a, b) => a.label.localeCompare(b.label));
  const timerRows = timers
    .filter((t) => matches([t.label, t.state, t.config.cron, cronToEnglish(t.config.cron), t.config.outcome.kind], q))
    .sort((a, b) => a.label.localeCompare(b.label));
  const counts = { webhooks: hookRows.length, timers: timerRows.length };
  const noun = kind === "webhooks" ? "webhook" : "timer";
  const empty = kind === "webhooks" ? hookRows.length === 0 : timerRows.length === 0;

  return (
    <Page>
      <PageHeader
        title="Subscriptions"
        toolbar={
          <div className="grid w-full gap-3">
            <SubscriptionTabs kind={kind} counts={counts} href={{ webhooks: href("webhooks", q), timers: href("timers", q) }} />
            <ServiceFilter
              key={`${kind}:${q}`}
              initial={q}
              base={BASE}
              keep={kind === "webhooks" ? {} : { kind }}
              label={`Filter ${noun}s`}
              placeholder={`Filter ${noun}s`}
              className="w-full"
            />
          </div>
        }
      />
      <PageBody>
        {empty ? (
          q ? (
            <EmptyState
              title={`No ${noun}s match “${q}”`}
              action={
                <Link href={href(kind, "")} className="text-sm text-foreground hover:underline">
                  Clear filter
                </Link>
              }
            />
          ) : (
            <EmptyState
              title={`No ${noun}s yet`}
              description={kind === "webhooks" ? "Ask the agent to listen for an event." : "Ask the agent to schedule something."}
            />
          )
        ) : kind === "webhooks" ? (
          <Webhooks rows={hookRows} names={names} rawPage={rawPage} pageHref={(p) => href("webhooks", q, p)} />
        ) : (
          <Timers rows={timerRows} rawPage={rawPage} pageHref={(p) => href("timers", q, p)} />
        )}
      </PageBody>
    </Page>
  );
}
