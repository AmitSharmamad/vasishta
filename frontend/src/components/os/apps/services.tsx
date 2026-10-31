// Services, as a desktop window draws it: a list and its detail side by side,
// as a settings app reads, inside the window frame (frame.tsx), which holds
// which to show (all, the ones that need you, the connected), the filter and
// the view (a list of rows, or tiles), all in the window's address. Each service says its mark, its name, its tool, sign-in
// and host, and the one step it owes or how it stands; on the right the chosen
// one (`?open=`), the same parts the Services page's side panel draws, framed
// here inside the window instead of a sheet over the page. The choices ride
// the window's address. Read through the agent's client only.
import Link from "next/link";
import { AgentError, listServices, type ServiceRow } from "@/lib/agent";
import { gateFace, gateOfStanding } from "@/lib/gate";
import { Icons } from "@/lib/icons";
import { Mark } from "@/lib/marks";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState } from "@/components/app/empty-state";
import { RecordList, RecordRow } from "@/components/app/record-list";
import { LinkMenu } from "@/components/app/link-menu";
import { GateBadge } from "@/components/vasishta/gate-badge";
import { serviceMenu, ServicePanel, type ServiceParts } from "@/components/vasishta/service-panel";
import type { View } from "../apps";

type Show = "all" | "needs" | "connected";

const SHOWS: Show[] = ["all", "needs", "connected"];

const hostOf = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

/** A service's one line: its tool, how it is proven, its host. */
function metaOf(service: ServiceRow): string {
  const url = typeof service.config.url === "string" ? service.config.url : "";
  return [service.config.tool, service.auth, url ? hostOf(url) : ""].filter(Boolean).join(" · ");
}

export async function ServicesApp({ search }: { search: Promise<Record<string, string>> }) {
  const params = await search;
  const open = params.open ?? "";
  // A list unless the frame asked for tiles (its Services view starts as a list, apps.ts).
  const view: View = params.view === "grid" ? "grid" : "list";
  const q = (params.q ?? "").toLowerCase();
  const show: Show = SHOWS.includes(params.show as Show) ? (params.show as Show) : "all";
  /** This list's address, with a service open or not. */
  const to = ({ open: opened }: { open?: string }) => {
    const next = new URLSearchParams(params);
    next.delete("error");
    if (opened) next.set("open", opened);
    else next.delete("open");
    const query = next.toString();
    return query ? `/services?${query}` : "/services";
  };
  const panel = open ? <ServicePanel key={open} slug={open} error={params.error || undefined} closeHref={to({})} frame={(parts) => <Pane {...parts} close={to({})} />} /> : null;

  let all;
  try {
    all = (await listServices("", 0, 500)).services ?? [];
  } catch (e) {
    return (
      <div className="p-4">
        <ErrorState title="Couldn’t load your services." message={e instanceof AgentError ? e.message : "the service list couldn’t be read"} />
      </div>
    );
  }
  const services = (show === "all" ? all : all.filter((s) => gateFace(gateOfStanding(s)).group === show)).filter((s) => !q || s.name.toLowerCase().includes(q));

  return (
    <div className="flex h-full min-h-0">
      <div className={cn("flex flex-col gap-3 overflow-y-auto", open ? "w-80 shrink-0 p-3" : "min-w-0 flex-1 p-4")}>
        {!services.length ? (
          <EmptyState title="No services here" description={show === "all" ? "Nothing is installed. Ask the agent to install a service." : "Try another filter."} />
        ) : view === "grid" && !open ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-2.5">
            {services.map((service) => {
              const gate = gateOfStanding(service);
              return (
                <LinkMenu key={service.name} label={service.name} items={serviceMenu(service.name, gate, to({ open: service.name }))}>
                  <Link
                    href={to({ open: service.name })}
                    scroll={false}
                    className="flex flex-col items-center gap-2.5 rounded-lg bg-card p-4 text-center shadow-card hover:bg-secondary"
                  >
                    <span className="grid size-12 place-items-center rounded-xl bg-secondary [&_svg]:size-6">
                      <Mark slug={service.name} />
                    </span>
                    <span className="w-full truncate text-ui font-medium">{service.name}</span>
                    <span className="w-full truncate text-xs text-faint">{metaOf(service)}</span>
                    <GateBadge gate={gate} />
                  </Link>
                </LinkMenu>
              );
            })}
          </div>
        ) : (
          <RecordList label="Services">
            {services.map((service) => {
              const gate = gateOfStanding(service);
              const face = gateFace(gate);
              const opens = to({ open: service.name });
              return (
                <LinkMenu key={service.name} label={service.name} items={serviceMenu(service.name, gate, opens)}>
                  <RecordRow
                    href={opens}
                    scroll={false}
                    selected={service.name === open}
                    icon={<Mark slug={service.name} />}
                    title={service.name}
                    meta={metaOf(service) || undefined}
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
      </div>
      {panel}
    </div>
  );
}

/** The chosen service, as the right half of the window: its name and standing, the body, Uninstall at the foot. */
function Pane({ title, meta, footer, body, close }: ServiceParts & { close: string }) {
  return (
    <section aria-label="Service" className="flex min-w-0 flex-1 flex-col bg-card shadow-[-1px_0_0_0_var(--border)]">
      <header className="flex items-start gap-3 border-b border-border px-6 pt-5 pb-4">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <h2 className="flex items-center gap-3 text-lg font-medium">{title}</h2>
          {meta ? <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-ui text-muted-foreground">{meta}</div> : null}
        </div>
        <Button variant="ghost" size="icon-sm" asChild>
          <Link href={close} aria-label="Close" scroll={false}>
            <Icons.Close />
          </Link>
        </Button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{body}</div>
      {footer ? <div className="flex items-center gap-2 border-t border-border px-6 py-3">{footer}</div> : null}
    </section>
  );
}
