// The memories leaf: the user's window onto what the agent keeps across
// chats — facts and procedures, most used first — on the List page recipe,
// like Subscriptions: a filter field and the kind chips in the toolbar, one
// table, the foot band with the count and the pager. A row opens the memory in
// a sheet (`?open=<id>`). The page reads the rows from the agent's server and
// hands them to <MemoriesConsole/>, which owns the one write, Forget. The agent
// writes memories through the chat; there is no New here. The whole state is
// the URL (`?q=&kind=&page=&open=`), so a view and an open memory stay
// linkable; a failed read shows the error in place of the page.
import type { Metadata } from "next";
import Link from "next/link";
import { AgentError, listMemories, type MemoryRow } from "@/lib/agent";
import { Page, PageBody, PageHeader } from "@/components/app/page";
import { EmptyState, ErrorState } from "@/components/app/empty-state";
import { ListFooter } from "@/components/app/list-footer";
import { RetryButton } from "@/components/app/retry-button";
import { FilterChips } from "@/components/vasishta/filter-chips";
import { MemoriesConsole } from "@/components/vasishta/memories-console";
import { ServiceFilter } from "@/components/vasishta/service-filter";

export const metadata: Metadata = {
  title: "Memories · Vasishta",
  description: "Facts and procedures the agent keeps across chats, most used first.",
};

export const dynamic = "force-dynamic";

const PER_PAGE = 20;
const BASE = "/memories";
const KINDS = [
  { value: "all", label: "All" },
  { value: "fact", label: "Facts" },
  { value: "procedure", label: "Procedures" },
] as const;
type Kind = (typeof KINDS)[number]["value"];

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** A list href that keeps the filter and the kind and swaps the page. */
function href(q: string, kind: Kind, page = 1): string {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (kind !== "all") params.set("kind", kind);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `${BASE}?${query}` : BASE;
}

/** Every word of the filter must be in the memory. */
function matches(m: MemoryRow, q: string): boolean {
  if (!q) return true;
  const hay = m.body.toLowerCase();
  return q.toLowerCase().split(/\s+/).every((w) => hay.includes(w));
}

export default async function MemoriesPage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const q = one(params.q).trim();
  const rawKind = one(params.kind);
  const kind: Kind = rawKind === "fact" || rawKind === "procedure" ? rawKind : "all";
  const requested = Math.max(Number(one(params.page)) || 1, 1);
  const open = one(params.open).trim() || undefined;

  let all: MemoryRow[];
  try {
    all = await listMemories();
  } catch (error) {
    return (
      <Page>
        <PageHeader title="Memories" />
        <PageBody>
          <ErrorState
            title="Couldn’t load your memories."
            message="The agent’s server didn’t answer. Try again in a moment."
            hint={error instanceof AgentError ? error.message : "the memories could not be read"}
            action={<RetryButton />}
          />
        </PageBody>
      </Page>
    );
  }

  const rows = all.filter((m) => (kind === "all" || m.kind === kind) && matches(m, q));
  const pages = Math.max(1, Math.ceil(rows.length / PER_PAGE));
  const page = Math.min(requested, pages);
  const shown = rows.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const noun = rows.length === 1 ? "memory" : "memories";

  return (
    <Page>
      <PageHeader
        title="Memories"
        toolbar={
          all.length ? (
            <div className="grid w-full gap-3">
              <ServiceFilter
                key={`${kind}:${q}`}
                initial={q}
                base={BASE}
                keep={kind === "all" ? {} : { kind }}
                label="Filter memories"
                placeholder="Filter memories"
                className="w-full"
              />
              <FilterChips options={KINDS} active={kind} href={(k) => href(q, k)} label="Kind" />
            </div>
          ) : undefined
        }
      />
      <PageBody>
        {all.length === 0 ? (
          <EmptyState title="No memories yet" description="The agent remembers facts and procedures from your chats." />
        ) : rows.length === 0 ? (
          <EmptyState
            title={q ? `No memories match “${q}”` : `No ${kind === "fact" ? "facts" : "procedures"} yet`}
            action={
              <Link href={BASE} className="text-sm text-foreground hover:underline">
                Clear filter
              </Link>
            }
          />
        ) : (
          <MemoriesConsole
            rows={shown}
            all={all}
            open={open}
            closeHref={href(q, kind, page)}
            footer={
              <ListFooter
                page={page}
                pages={pages}
                perPage={PER_PAGE}
                total={rows.length}
                noun={noun}
                href={(p) => href(q, kind, p)}
              />
            }
          />
        )}
      </PageBody>
    </Page>
  );
}
