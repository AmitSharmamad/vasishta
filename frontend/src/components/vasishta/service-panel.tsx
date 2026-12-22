// One service, as the side panel over the Services list — everything you do
// with it in one place, no tabs: what it needs first (its credential, or the
// app and the browser sign-in), then the rest as folds (its webhooks, its base
// URL, its details), and Uninstall quiet in the footer. A server component: it
// reads the service and where it stands from the agent's server, its auth row
// and its webhooks, and hands the finished parts to a frame: the client
// `ServiceSheet` by default, or the caller's own (the desktop draws them
// inside its Applications window). `?error=` from the sign-in route shows at the top.
// `serviceMenu` is a service row's right-click menu, for both lists that draw one.
import {
  AgentError,
  getService,
  getServiceAuth,
  listServices,
  listWebhooks,
  type WebhookRow,
} from "@/lib/agent";
import { gateFace, gateOfStanding, shareable, type Gate } from "@/lib/gate";
import type { LinkItem } from "@/components/app/link-menu";
import { Icons } from "@/lib/icons";
import { Mark } from "@/lib/marks";
import { EmptyState, ErrorState } from "@/components/app/empty-state";
import { Facts } from "@/components/app/facts";
import type { MetaItem } from "@/components/app/meta-list";
import { State } from "@/components/app/state";
import { LocalTime } from "@/components/vasishta/local-time";
import { GateBadge } from "@/components/vasishta/gate-badge";
import { ServiceSheet } from "@/components/vasishta/service-sheet";
import { ConnectForm } from "@/components/vasishta/connect-form";
import { AuthenticatePanel } from "@/components/vasishta/authenticate-panel";
import { UninstallService } from "@/components/vasishta/uninstall-service";

/** A closed section with its one-line state on the right; opens in place. */
function Fold({
  icon: Icon,
  title,
  detail,
  children,
}: {
  icon: typeof Icons.Webhook;
  title: string;
  detail: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <details className="group border-t border-border">
      <summary className="flex h-12 cursor-pointer list-none items-center gap-3 text-ui [&::-webkit-details-marker]:hidden">
        <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <span className="flex-1 text-foreground">{title}</span>
        <span className="min-w-0 truncate text-xs text-faint">{detail}</span>
        <Icons.Disclose
          className="size-3.5 shrink-0 text-faint transition-transform duration-(--motion-2) group-open:rotate-180"
          aria-hidden
        />
      </summary>
      <div className="flex flex-col gap-4 pb-5 pl-7">{children}</div>
    </details>
  );
}

function hostOf(baseUrl: string): string {
  try {
    return new URL(baseUrl).hostname || baseUrl;
  } catch {
    return baseUrl || "—";
  }
}

/** A service row's right-click menu: open its panel, the step it owes (which
 *  the panel takes), copy its name. Uninstall and Disconnect live in the panel. */
export function serviceMenu(name: string, gate: Gate, opens: string): LinkItem[] {
  const step = gateFace(gate).action;
  return [
    { label: "Open", open: opens, primary: true },
    "rule",
    ...(step ? [{ label: step === "Connect" ? "Connect…" : step, open: opens }] : []),
    "rule",
    { label: "Copy name", copy: name },
  ];
}

/** What the panel is made of, for a frame to draw: the title, the line under it, the footer and the body. */
export type ServiceParts = {
  title: React.ReactNode;
  meta: React.ReactNode;
  footer?: React.ReactNode;
  body: React.ReactNode;
};

function webhookLine(hooks: WebhookRow[]): string {
  if (hooks.length === 0) return "None";
  const live = hooks.filter((h) => h.state === "live").length;
  return `${hooks.length} registered${live ? ` · ${live} live` : ""}`;
}

export async function ServicePanel({
  slug,
  error,
  closeHref,
  frame,
}: {
  slug: string;
  error?: string;
  closeHref: string;
  /** Draws the parts; the side sheet over the list when not given. */
  frame?: (parts: ServiceParts) => React.ReactNode;
}) {
  const draw =
    frame ??
    (({ title, meta, footer, body }: ServiceParts) => (
      <ServiceSheet title={title} meta={meta} footer={footer} closeHref={closeHref}>
        {body}
      </ServiceSheet>
    ));
  const title = (
    <>
      <Mark slug={slug} className="size-5 text-muted-foreground" />
      {slug}
    </>
  );

  let service;
  try {
    service = await getService(slug);
  } catch (e) {
    const missing = e instanceof AgentError && e.status === 404;
    return draw({
      title,
      meta: null,
      body: missing ? (
        <EmptyState title="Not installed" description={`No service is named ${slug}.`} />
      ) : (
        <ErrorState
          title="Couldn’t load this service."
          message="Something went wrong on the agent’s server. Try again in a moment."
          hint={e instanceof AgentError ? e.message : "the service couldn’t be read"}
        />
      ),
    });
  }

  const gate = gateOfStanding(service);
  const face = gateFace(gate);

  // The auth row carries the scheme's own facts (its allowed hosts); the
  // webhooks are the signed-in user's, filtered to this service. A failed read only
  // empties its part. The two reads are independent, so they ride together.
  const [auth, hooks, all] = await Promise.all([
    getServiceAuth(slug, "api").catch(() => null),
    listWebhooks().catch((): WebhookRow[] => []),
    listServices("", 0, 200).catch(() => null),
  ]);
  // A sign-in goes through the vendor's page; a grant with none (client_credentials) takes its token on the call.
  const canAuthenticate = service.auth === "oauth" && service.registered && typeof auth?.config.authorize_url === "string";
  const webhooks = hooks.filter((h) => h.service_id === service.id);
  // The services this one may be proven as: a registered app, or a credential on the row.
  const others = (all?.services ?? [])
    .filter((row) => row.name !== service.name && shareable(row))
    .map((row) => row.name);

  const baseUrl = typeof service.config.url === "string" ? service.config.url : "";
  const version = typeof service.config.version === "string" ? service.config.version : "";
  const hosts = auth?.config.allowed_hosts ?? [];
  const details: MetaItem[] = [
    ["Kind", service.config.tool || "—"],
    ["Auth", service.auth ?? "—"],
    ["Version", version || "—"],
    ["Installed", <LocalTime key="installed" seconds={Date.parse(service.installed_at) / 1000} />],
    ["Allowed hosts", hosts.length ? hosts.join(", ") : "—", { mono: hosts.length > 0 }],
  ];

  const meta = (
    <>
      <GateBadge gate={gate} />
      <span>{service.config.tool || "service"}</span>
    </>
  );

  // What it needs first: its credential type and the secret, or the app and
  // then the sign-in; the form is always there, since the user says how the
  // service is proven, whatever its spec declared.
  const connection = (
    <>
      <ConnectForm
        name={service.name}
        scheme={auth?.config ?? null}
        credential={service.credential}
        expiresAt={service.expires_at}
        others={others}
      />
      {canAuthenticate ? <AuthenticatePanel key={gate} slug={service.name} initialGate={gate} /> : null}
    </>
  );

  return draw({
    title,
    meta,
    footer: <UninstallService slug={service.name} />,
    body: (
      <>
        {error ? (
          <ErrorState
            title="Sign-in didn’t finish."
            message={error}
            hint="Try signing in again."
            className="mb-6"
          />
        ) : null}
        <p className="mb-5 text-ui text-muted-foreground">{face.blurb}</p>
        <div className="mb-6">{connection}</div>

        <Fold icon={Icons.Webhook} title="Webhooks" detail={webhookLine(webhooks)}>
          {webhooks.length === 0 ? (
            <p className="text-ui text-muted-foreground">
              No webhooks yet. Ask the agent to listen for one.
            </p>
          ) : (
            <ul className="grid gap-2">
              {webhooks.map((h) => (
                <li key={h.id} className="flex items-center justify-between gap-3 text-ui">
                  <span className="min-w-0 truncate font-mono text-xs text-foreground">{h.label}</span>
                  <span className="flex items-center gap-3 text-xs text-faint">
                    <span>{h.config.outcome.kind}</span>
                    <State state={h.state} />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Fold>
        <Fold icon={Icons.BaseUrl} title="Base URL" detail={hostOf(baseUrl)}>
          <p className="font-mono text-xs text-foreground">{baseUrl || "—"}</p>
          <p className="text-ui text-muted-foreground">
            Comes from the service&rsquo;s API spec. Reinstall it to change it.
          </p>
        </Fold>
        <Fold icon={Icons.Info} title="Details" detail={[service.config.tool, version].filter(Boolean).join(" · ")}>
          <Facts items={details} className="sm:grid-cols-2 lg:grid-cols-2" />
        </Fold>
      </>
    ),
  });
}
