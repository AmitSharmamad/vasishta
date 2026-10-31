// The search leaf, on the List page recipe: the box across the header's
// toolbar (the facet chips under it once there are results), then one result
// list — its head band the count, its foot band where you are and the pager.
// Cold, the list holds a few openers instead. A result opens its own page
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
import { searchHref } from "@/lib/search-url";
import { Page, PageBody, PageHeader } from "@/components/app/page";
import { EmptyState, ErrorState } from "@/components/app/empty-state";
import { ListFooter } from "@/components/app/list-footer";
import { RetryButton } from "@/components/app/retry-button";
import { SearchBox } from "@/components/vasishta/search-box";
import { FilterChips } from "@/components/vasishta/filter-chips";
import { Openers, Results } from "@/components/vasishta/results";

export const metadata: Metadata = {
  title: "Search · Vasishta",
  description:
    "Find what any service can do, ranked the way the agent ranks it.",
};

/** Openers for a cold box — the corpus is API specs, so they read as capability
 *  questions, which is what the searcher is tuned for. */
const OPENERS = [
  "send a slack message",
  "create a calendar event",
  "list posthog dashboards",
  "refund a payment",
];

const PER_PAGE = SEARCH_LIMIT;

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

/** Every state wears the one frame: the box across the toolbar, the facet
 *  chips (when there are any) under it, the body full width. */
function Leaf({
  q,
  description,
  narrow,
  children,
}: {
  q: string;
  description?: React.ReactNode;
  narrow?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Page>
      <PageHeader
        title="Search"
        description={
          description ??
          "Service docs, ranked the way the agent ranks it."
        }
        toolbar={
          <div className="flex flex-col gap-3">
            <SearchBox key={q} initial={q} autoFocus={!q} className="w-full" placeholder="Search what services can do" />
            {narrow}
          </div>
        }
      />
      <PageBody>
        <div className="flex flex-col gap-4">{children}</div>
      </PageBody>
    </Page>
  );
}

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const params = await searchParams;
  const q = one(params.q).trim();
  const services = servicesOf(one(params.services));
  // Before a query the page is a search engine's front page: the box in the
  // middle, large, and a few queries to try under it as chips. Once there is
  // a query the box moves to the header and the results take the page.
  if (!q) {
    return (
      <Page>
        <PageHeader title="Search" />
        <PageBody>
          <div className="mx-auto flex min-h-[55dvh] max-w-xl flex-col items-center justify-center gap-6">
            <p className="text-center text-base text-muted-foreground">
              Find what any service can do, ranked the way the agent ranks it.
            </p>
            <SearchBox size="lg" autoFocus className="w-full" placeholder="Search what services can do" />
            <Openers queries={OPENERS} href={(o) => searchHref({ q: o, services })} />
          </div>
        </PageBody>
      </Page>
    );
  }

  const page = Math.max(Number(one(params.page)) || 1, 1);
  let found;
  try {
    found = await search(q, services, (page - 1) * PER_PAGE, PER_PAGE);
  } catch (error) {
    return (
      <Leaf q={q}>
        <ErrorState
          title="Couldn’t run the search."
          message="The agent’s server didn’t answer. Try again in a moment."
          hint={
            error instanceof AgentError
              ? error.message
              : "Couldn’t read the search results."
          }
          action={<RetryButton />}
        />
      </Leaf>
    );
  }

  const hits = found.hits;
  const pages = Math.max(1, Math.ceil(found.total / PER_PAGE));
  // The chips: every service with a match, most first; one narrows to it, All widens again.
  const narrowing = Object.entries(found.facets).map(([name, n]) => ({
    value: name,
    label: name,
    count: n,
  }));
  const count = `About ${found.total}`;

  if (hits.length === 0) {
    return (
      <Leaf q={q} description="No results">
        <EmptyState
          title={
            <>
              Nothing matches <span className="font-mono">{q}</span>
              {services.length ? <> in {services.join(", ")}</> : null}
            </>
          }
          description="Try saying what you want to do, or name the service."
          action={
            <Link
              href={services.length ? searchHref({ q }) : "/search"}
              className="text-sm text-foreground hover:underline"
            >
              {services.length ? "Search every service" : "Clear search"}
            </Link>
          }
        />
      </Leaf>
    );
  }

  return (
    <Leaf
      q={q}
      description={`${count} results${services.length ? ` · in ${services.join(", ")}` : ""}`}
      narrow={
        narrowing.length > 0 ? (
          <FilterChips
            options={[{ value: "", label: "All" }, ...narrowing]}
            active={services.length === 1 ? services[0]! : ""}
            href={(name) => searchHref({ q, services: name ? [name] : [] })}
            label="Filter by service"
          />
        ) : undefined
      }
    >
      <Results
        hits={hits}
        q={q}
        page={page}
        used={found.used}
        meta={`About ${found.total.toLocaleString()} ${found.total === 1 ? "result" : "results"}${services.length ? ` in ${services.join(", ")}` : ""}`}
        footer={
          // The count is already above the results; the foot is the pager alone.
          pages > 1 ? (
            <ListFooter
              page={page}
              pages={pages}
              perPage={PER_PAGE}
              total={found.total}
              noun={found.total === 1 ? "result" : "results"}
              href={(p) => searchHref({ q, services, page: p })}
            />
          ) : undefined
        }
      />
    </Leaf>
  );
}
