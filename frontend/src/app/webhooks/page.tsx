// The webhooks leaf: the webhooks the agent registered, each something
// arrives through (the timers are the Clock's, app/clock): a filter field in
// the toolbar, then the list (components/vasishta/subscription-list.tsx, the
// Hybrid one: icons in named columns for what repeats, words for what is the
// trigger's own and for a state that needs you). The whole state is the URL
// (`?q=&page=`); reads are always fresh, and a failed read shows the error in
// place of the page until the data is back.
import type { Metadata } from "next";
import Link from "next/link";

import { AgentError, listServices, listWebhooks, type WebhookRow } from "@/lib/agent";
import { Page, PageBody, PageHeader } from "@/components/app/page";
import { EmptyState, ErrorState } from "@/components/app/empty-state";
import { RetryButton } from "@/components/app/retry-button";
import { ServiceFilter } from "@/components/vasishta/service-filter";
import { Webhooks } from "@/components/vasishta/subscription-list";

export const metadata: Metadata = {
  title: "Webhooks · Vasishta",
  description: "Every webhook the agent listens on.",
};

export const dynamic = "force-dynamic";

const BASE = "/webhooks";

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


export default async function WebhooksPage({ searchParams }: Ctx) {
  const { q: rawQ, page: rawPage } = await searchParams;
  const q = (rawQ ?? "").trim();

  let hooks: WebhookRow[];
  const names = new Map<string, string>();
  try {
    const [rows, services] = await Promise.all([listWebhooks(), listServices("", 0, 500)]);
    hooks = rows;
    for (const s of services.services) names.set(s.id, s.name);
  } catch (error) {
    return (
      <Page>
        <PageHeader title="Webhooks" />
        <PageBody>
          <ErrorState
            title="Couldn’t load your webhooks."
            message="The agent’s server didn’t answer. Try again in a moment."
            hint={error instanceof AgentError ? error.message : "the webhooks are unreachable"}
            action={<RetryButton />}
          />
        </PageBody>
      </Page>
    );
  }

  const rows = hooks
    .filter((h) => matches([h.label, names.get(h.service_id) ?? "", h.state, h.config.outcome.kind], q))
    .sort((a, b) => a.label.localeCompare(b.label));

  return (
    <Page>
      <PageHeader
        title="Webhooks"
        toolbar={<ServiceFilter key={q} initial={q} base={BASE} keep={{}} label="Filter webhooks" placeholder="Filter webhooks" className="w-full" />}
      />
      <PageBody>
        {rows.length === 0 ? (
          q ? (
            <EmptyState
              title={`No webhooks match “${q}”`}
              action={
                <Link href={href("")} className="text-sm text-foreground hover:underline">
                  Clear filter
                </Link>
              }
            />
          ) : (
            <EmptyState title="No webhooks yet" description="Ask the agent to listen for an event." />
          )
        ) : (
          <Webhooks rows={rows} names={names} rawPage={rawPage} pageHref={(p) => href(q, p)} />
        )}
      </PageBody>
    </Page>
  );
}
