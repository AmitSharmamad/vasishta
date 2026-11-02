// Search: what your connected services can do, searched the way the agent
// searches it: the services' own documentation, where the desktop's global
// search (Ctrl K) finds apps and chats.
//
// Laid out as a search engine is. Cold, it is a front page: the name, the box
// in the middle, large, and a few queries to try. With a query, the box rides
// a bar across the top with the service tabs under it (All, then every
// service with a match, most first), then one column of results with room
// between them, and a numbered pager under them. A result opens its own page
// (`/search/doc/…`).
//
// Two routes of the agent's server stand behind it: `GET /search` ranks (the
// SAME ranking the agent's search tool reads, a page at a time) and
// `GET /documents/{id}` answers one document. It is a server leaf:
// the query, the services and the page live in the URL, so a search is
// linkable and the back button walks the history.
import Link from "next/link";
import type { Metadata } from "next";
import { AgentError, SEARCH_LIMIT, search } from "@/lib/agent";
import { Icons } from "@/lib/icons";
import { searchHref } from "@/lib/search-url";
import { cn } from "@/lib/utils";
import { Page } from "@/components/app/page";
import { EmptyState, ErrorState } from "@/components/app/empty-state";
import { RetryButton } from "@/components/app/retry-button";
import { SearchBox } from "@/components/vasishta/search-box";
import { Openers, Results, serviceName } from "@/components/vasishta/results";

export const metadata: Metadata = {
  title: "Search · Vasishta",
  description: "Search what your connected services can do, ranked the way the agent ranks it.",
};

/** Openers for a cold box — the corpus is API specs, so they read as capability
 *  questions, which is what the searcher is tuned for. */
const OPENERS = ["send a slack message", "create a calendar event", "list posthog dashboards", "refund a payment"];

const PER_PAGE = SEARCH_LIMIT;
const PLACEHOLDER = "Search what your services can do";

type Search = Record<string, string | string[] | undefined>;

function one(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

/** The services the URL narrows to, in its order; `services=a,b` means any of them. */
function servicesOf(value: string): string[] {
  return value
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/** With a query: the bar (the box, then the tabs under it) and the results under that. */
function Bar({ q, tabs, children }: { q: string; tabs?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Page>
      <header className="sticky top-0 z-10 bg-background px-6 pt-5 shadow-bar max-md:px-4">
        <SearchBox key={q} initial={q} size="lg" className="w-full max-w-2xl" placeholder={PLACEHOLDER} />
        <div className="mt-3 min-h-px">{tabs}</div>
      </header>
      <div className="px-6 py-6 max-md:px-4">{children}</div>
    </Page>
  );
}

/** The service tabs under the box, as a results page's tabs: All, then each service with a match, its count beside it. */
function Tabs({ q, facets, active }: { q: string; facets: [string, number][]; active: string }) {
  const tabs = [{ value: "", label: "All", count: undefined as number | undefined }, ...facets.map(([name, n]) => ({ value: name, label: serviceName(name), count: n }))];
  return (
    <nav aria-label="Filter by service" className="-mb-px flex gap-6 overflow-x-auto [scrollbar-width:none]">
      {tabs.map((t) => {
        const on = t.value === active;
        return (
          <Link
            key={t.value || "all"}
            href={searchHref({ q, services: t.value ? [t.value] : [] })}
            aria-current={on ? "page" : undefined}
            className={cn(
              "flex shrink-0 items-center gap-2 py-2 text-ui outline-none hover:text-foreground focus-visible:underline",
              on ? "text-foreground shadow-[inset_0_-2px_0_0_var(--foreground)]" : "text-muted-foreground",
            )}
          >
            {t.label}
            {t.count !== undefined ? <span className="text-xs text-muted-foreground tabular-nums">{t.count}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}

/** A results page's pager: Previous, the page numbers around this one, Next. */
function Pager({ page, pages, href }: { page: number; pages: number; href: (p: number) => string }) {
  const first = Math.max(1, Math.min(page - 4, pages - 9));
  const shown = Array.from({ length: Math.min(10, pages) }, (_, i) => first + i);
  const step = "grid h-8 min-w-8 place-items-center rounded-md px-2 text-ui outline-none hover:bg-wash focus-visible:ring-2 focus-visible:ring-ring";
  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center gap-1">
      {page > 1 ? (
        <Link href={href(page - 1)} className={cn(step, "flex gap-1 text-muted-foreground")}>
          <Icons.ChevronLeft className="size-4" />
          Previous
        </Link>
      ) : null}
      {shown.map((p) =>
        p === page ? (
          <span key={p} aria-current="page" className={cn(step, "bg-secondary font-medium hover:bg-secondary")}>
            {p}
          </span>
        ) : (
          <Link key={p} href={href(p)} className={cn(step, "text-muted-foreground")} aria-label={`Page ${p}`}>
            {p}
          </Link>
        ),
      )}
      {page < pages ? (
        <Link href={href(page + 1)} className={cn(step, "flex gap-1 text-muted-foreground")}>
          Next
          <Icons.ChevronRight className="size-4" />
        </Link>
      ) : null}
    </nav>
  );
}

export default async function SearchPage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const q = one(params.q).trim();
  const services = servicesOf(one(params.services));
  // Before a query the page is a search engine's front page.
  if (!q) {
    return (
      <Page>
        <div className="mx-auto flex min-h-[70dvh] w-full max-w-xl flex-col items-center justify-center gap-6 px-4">
          <div className="flex flex-col items-center gap-2 text-center">
            <h1 className="type-display">Search</h1>
            <p className="text-ui text-muted-foreground">Search what your connected services can do, ranked the way the agent ranks it.</p>
          </div>
          <SearchBox size="lg" autoFocus className="w-full" placeholder={PLACEHOLDER} />
          <Openers queries={OPENERS} href={(o) => searchHref({ q: o, services })} />
        </div>
      </Page>
    );
  }

  const page = Math.max(Number(one(params.page)) || 1, 1);
  let found;
  try {
    found = await search(q, services, (page - 1) * PER_PAGE, PER_PAGE);
  } catch (error) {
    return (
      <Bar q={q}>
        <ErrorState
          className="max-w-2xl"
          title="Couldn’t run the search."
          message="The agent’s server didn’t answer. Try again in a moment."
          hint={error instanceof AgentError ? error.message : "Couldn’t read the search results."}
          action={<RetryButton />}
        />
      </Bar>
    );
  }

  const hits = found.hits;
  const pages = Math.max(1, Math.ceil(found.total / PER_PAGE));
  const facets = Object.entries(found.facets);
  const active = services.length === 1 ? services[0]! : "";
  const tabs = facets.length ? <Tabs q={q} facets={facets} active={active} /> : undefined;

  if (hits.length === 0) {
    return (
      <Bar q={q} tabs={tabs}>
        <EmptyState
          className="max-w-2xl"
          title={
            <>
              Nothing matches <span className="font-mono">{q}</span>
              {services.length ? <> in {services.join(", ")}</> : null}
            </>
          }
          description="Try saying what you want to do, like “send a message”, or name the service."
          action={
            <Link href={services.length ? searchHref({ q }) : "/search"} className="text-ui text-foreground hover:underline">
              {services.length ? "Search every service" : "Clear search"}
            </Link>
          }
        />
      </Bar>
    );
  }

  return (
    <Bar q={q} tabs={tabs}>
      <Results
        hits={hits}
        q={q}
        page={page}
        used={found.used}
        meta={`About ${found.total.toLocaleString("en")} ${found.total === 1 ? "result" : "results"}${services.length ? ` in ${services.join(", ")}` : ""}`}
        footer={pages > 1 ? <Pager page={page} pages={pages} href={(p) => searchHref({ q, services, page: p })} /> : undefined}
      />
    </Bar>
  );
}
