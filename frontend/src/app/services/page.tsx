// The services leaf — every installed service and whether the agent can call
// it, in two verbs: a service is *installed* (the agent installs it from a spec
// in the chat) and then *connected* (it has a credential). Each row says where it
// stands — Connected, Not connected, Sign-in needed, No sign-in needed — and
// carries the one step it owes (Connect, Sign in) at its right edge. A row
// opens the service's side panel (`?open=<slug>`) over the list: credential,
// webhook, base URL, details, uninstall — never a page of its own. The whole
// state is the URL (`?q=&show=&page=&open=`), so a view is linkable and Back
// walks it.
import Link from "next/link";
import type { Metadata } from "next";
import { AgentError, listServices, type ServiceRow } from "@/lib/agent";
import { Page, PageBody, PageHeader } from "@/components/app/page";
import { RecordList, RecordRow } from "@/components/app/record-list";
import { LinkMenu } from "@/components/app/link-menu";
import { RetryButton } from "@/components/app/retry-button";
import { EmptyState, ErrorState } from "@/components/app/empty-state";
import { ListFooter } from "@/components/app/list-footer";
import { gateFace, gateOfStanding } from "@/lib/gate";
import { Mark } from "@/lib/marks";
import { Button } from "@/components/ui/button";
import { FilterChips } from "@/components/vasishta/filter-chips";
import { GateBadge } from "@/components/vasishta/gate-badge";
import { ServiceFilter } from "@/components/vasishta/service-filter";
import { serviceMenu, ServicePanel } from "@/components/vasishta/service-panel";

export const metadata: Metadata = {
  title: "Services · Vasishta",
  description: "Your installed services and whether the agent can use them.",
};

export const dynamic = "force-dynamic";

const PER_PAGE = 20;

type Show = "all" | "connected" | "needs" | "open";
const SHOWS: Show[] = ["all", "connected", "needs", "open"];

type Search = Record<string, string | string[] | undefined>;

function one(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

type View = { q: string; show: Show; page?: number; open?: string };

/** A `/services` href that keeps the view and swaps what is asked for. */
function href({ q, show, page, open }: View): string {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (show !== "all") params.set("show", show);
  if (page && page > 1) params.set("page", String(page));
  if (open) params.set("open", open);
  const query = params.toString();
  return query ? `/services?${query}` : "/services";
}

/** Every word must match the name, the kind, the auth or the state word. */
function matches(s: ServiceRow, q: string): boolean {
  if (!q) return true;
  const hay = `${s.name} ${s.config.tool} ${s.auth ?? ""} ${gateFace(gateOfStanding(s)).label}`.toLowerCase();
  return q.toLowerCase().split(/\s+/).every((w) => hay.includes(w));
}

/** The one field the row shows as its host; a database has none. */
function urlOf(s: ServiceRow): string {
  return typeof s.config.url === "string" ? s.config.url : "";
}

function groupOf(s: ServiceRow): Show {
  return gateFace(gateOfStanding(s)).group;
}

/** Host only — the full base URL truncates to noise, the host is the signal. */
function hostOf(baseUrl: string): string {
  if (!baseUrl) return "";
  try {
    return new URL(baseUrl).hostname || baseUrl;
  } catch {
    return baseUrl;
  }
}

function Leaf({
  view,
  description,
  chips,
  children,
}: {
  view: View;
  description?: React.ReactNode;
  chips?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Page>
      <PageHeader
        title="Services"
        description={description}
        toolbar={
          <div className="flex flex-col gap-3">
            <ServiceFilter
              key={view.q}
              initial={view.q}
              keep={view.show === "all" ? {} : { show: view.show }}
              placeholder="Filter services"
              className="w-full"
            />
            {chips}
          </div>
        }
      />
      <PageBody>{children}</PageBody>
    </Page>
  );
}

export default async function ServicesPage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const q = one(params.q).trim();
  const rawShow = one(params.show);
  const show: Show = SHOWS.includes(rawShow as Show) ? (rawShow as Show) : "all";
  const open = one(params.open).trim();
  const error = one(params.error).trim();
  const view: View = { q, show };

  // The panel, when a row is open — over whatever the list shows.
  const panel = open ? (
    <ServicePanel
      key={open}
      slug={open}
      error={error || undefined}
      closeHref={href({ ...view, page: Number(one(params.page)) || 1 })}
    />
  ) : null;

  // The whole catalog in one read (it is small): the chips count over it and
  // the filter, the chip and the page all slice it here.
  let all: ServiceRow[];
  try {
    all = (await listServices("", 0, 500)).services ?? [];
  } catch (e) {
    return (
      <Leaf view={view}>
        <ErrorState
          title="Couldn’t load your services."
          message="The agent’s server didn’t answer. Try again in a moment."
          hint={e instanceof AgentError ? e.message : "the service list couldn’t be read"}
          action={<RetryButton />}
        />
        {panel}
      </Leaf>
    );
  }

  const matching = all.filter((s) => matches(s, q));
  const count = (g: Show) => (g === "all" ? matching.length : matching.filter((s) => groupOf(s) === g).length);
  const rows = show === "all" ? matching : matching.filter((s) => groupOf(s) === show);
  const pages = Math.max(1, Math.ceil(rows.length / PER_PAGE));
  const page = Math.min(Math.max(Number(one(params.page)) || 1, 1), pages);
  const shown = rows.slice((page - 1) * PER_PAGE, page * PER_PAGE);

  const connected = all.filter((s) => groupOf(s) === "connected").length;
  const needs = all.filter((s) => groupOf(s) === "needs").length;
  const description = `${all.length} installed · ${connected} connected${needs ? ` · ${needs} need you` : ""}`;

  const chips = (
    <FilterChips
      label="Show"
      active={show}
      href={(v) => href({ q, show: v })}
      options={[
        { value: "all", label: "All", count: count("all") },
        { value: "connected", label: "Connected", count: count("connected") },
        { value: "needs", label: "Needs you", count: count("needs") },
        { value: "open", label: "No sign-in", count: count("open") },
      ]}
    />
  );

  return (
    <Leaf view={view} description={description} chips={chips}>
      {shown.length === 0 ? (
        <EmptyState
          title={q ? <>No service matches <span className="font-mono">{q}</span></> : "No services here"}
          description={
            q || show !== "all"
              ? "Try fewer words or another filter."
              : "Nothing is installed yet. Ask the agent to install a service."
          }
          action={
            q || show !== "all" ? (
              <Link href="/services" className="text-sm text-foreground hover:underline">
                Clear filters
              </Link>
            ) : undefined
          }
        />
      ) : (
        // One row a service: its mark, its name, its kind, sign-in and host on
        // one line; the step it owes (Connect, Sign in) at the right edge, or
        // its standing when that is the news. The row opens its panel.
        <RecordList
          label="Services"
          footer={
            <ListFooter
              page={page}
              pages={pages}
              perPage={PER_PAGE}
              total={rows.length}
              noun={rows.length === 1 ? "service" : "services"}
              href={(p) => href({ ...view, page: p })}
            />
          }
        >
          {shown.map((service) => {
            const gate = gateOfStanding(service);
            const face = gateFace(gate);
            const opens = href({ ...view, page, open: service.name });
            const meta = [service.config.tool, service.auth, hostOf(urlOf(service))].filter(Boolean).join(" · ");
            return (
              <LinkMenu key={service.name} label={service.name} items={serviceMenu(service.name, gate, opens)}>
                <RecordRow
                  href={opens}
                  scroll={false}
                  selected={service.name === open}
                  icon={<Mark slug={service.name} />}
                  title={service.name}
                  meta={meta || undefined}
                  state={
                    face.action ? (
                      <Button asChild size="sm" variant="outline">
                        <Link href={opens} scroll={false}>
                          {face.action}
                        </Link>
                      </Button>
                    ) : face.group === "connected" || face.group === "open" ? null : (
                      <GateBadge gate={gate} />
                    )
                  }
                />
              </LinkMenu>
            );
          })}
        </RecordList>
      )}
      {panel}
    </Leaf>
  );
}
