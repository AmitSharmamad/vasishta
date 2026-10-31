// The Subscriptions list, the Hybrid way: what repeats from row to row is an
// icon in a named column (the service's mark on the tile, what a fire does,
// the state, each with its word in a tooltip), what is the trigger's own stays
// words (its name, when it was added or when it fires), and a state that
// needs you says so in words ("Failed, check it"). One list for webhooks, one
// for timers, a page of rows at a time; the leaf (app/admin/subscriptions)
// filters and sorts them and names the pages' addresses. Each row carries its
// right-click menu (WebhookMenu, TimerMenu), beside the actions it repeats.
import type { TimerRow, WebhookRow } from "@/lib/agent";
import { cronToEnglish } from "@/lib/cron";
import { Icons } from "@/lib/icons";
import { Mark } from "@/lib/marks";
import { RecordList, RecordRow, type RecordHead } from "@/components/app/record-list";
import { ColumnIcon, StateIcon } from "@/components/app/state-icon";
import { ListFooter } from "@/components/app/list-footer";
import { LocalTime } from "@/components/vasishta/local-time";
import { SubscriptionActions, WebhookMenu } from "@/components/vasishta/subscription-actions";
import { TimerActions, TimerMenu } from "@/components/vasishta/timer-actions";
import { firesDoes } from "@/components/vasishta/timer-line";

const PER_PAGE = 20;
const BASE = "/admin/subscriptions";

/** What a fire does, in sentence case. */
const does = (kind: string) => {
  const line = firesDoes(kind);
  return line.charAt(0).toUpperCase() + line.slice(1);
};

/** What a fire does, as the Does column's icon, its words in the tooltip. */
function Does({ kind }: { kind: string }) {
  const Glyph = kind === "notify" ? Icons.Notifications : kind === "action" ? Icons.Bash : kind === "agent" ? Icons.Agent : Icons.Subscriptions;
  return (
    <ColumnIcon label={does(kind)} className="text-muted-foreground">
      <Glyph aria-hidden />
    </ColumnIcon>
  );
}

// The columns, the same widths in the head and in every row. On a phone the
// Does column steps aside; the trigger's own page says what a fire does.
const DOES = "w-12 max-sm:hidden";
const STATE = "w-40 max-sm:w-auto";
// The action slot holds its width so the columns line up; on a phone it goes
// (the trigger's own page has Stop), so the names keep their room.
const WEBHOOK_ACTION = "w-20 max-sm:hidden";
const TIMER_ACTION = "w-36 gap-2 max-sm:hidden";
const columns = (name: string, action: string): RecordHead => ({
  name,
  cells: [
    { label: "Does", className: DOES },
    { label: "State", className: STATE },
  ],
  action,
});


/** The page of rows the URL names, and where the pager stands. */
function paged<T>(rows: T[], rawPage: string | undefined): { shown: T[]; page: number; pages: number } {
  const pages = Math.max(1, Math.ceil(rows.length / PER_PAGE));
  const page = Math.min(Math.max(Number(rawPage) || 1, 1), pages);
  return { shown: rows.slice((page - 1) * PER_PAGE, page * PER_PAGE), page, pages };
}


export function Webhooks({ rows, names, rawPage, pageHref }: { rows: WebhookRow[]; names: Map<string, string>; rawPage?: string; pageHref: (page: number) => string }) {
  const { shown, page, pages } = paged(rows, rawPage);
  return (
    <RecordList
      label="Webhooks"
      head={columns("Webhook", WEBHOOK_ACTION)}
      footer={
        <ListFooter
          page={page}
          pages={pages}
          perPage={PER_PAGE}
          total={rows.length}
          noun={rows.length === 1 ? "webhook" : "webhooks"}
          href={pageHref}
        />
      }
    >
      {shown.map((hook) => {
        const service = names.get(hook.service_id);
        const href = `${BASE}/${hook.id}`;
        return (
          <WebhookMenu key={hook.id} id={hook.id} label={hook.label} state={hook.state} href={href} service={service}>
            <RecordRow
              href={href}
              // The service's own mark tells the rows apart at a glance; the line
              // is the webhook's own: when it was added.
              icon={service ? <Mark slug={service} /> : <Icons.Webhook />}
              title={hook.label}
              muted={hook.state !== "live" && hook.state !== "pending_handshake"}
              meta={
                <>
                  {service ? <span className="sr-only">{service} webhook · </span> : null}
                  Added <LocalTime seconds={Math.floor(Date.parse(hook.created_at) / 1000)} relative />
                </>
              }
              cells={[
                { node: <Does kind={hook.config.outcome.kind} />, className: DOES },
                { node: <StateIcon state={hook.state} />, className: STATE },
              ]}
              actionClassName={WEBHOOK_ACTION}
              action={<SubscriptionActions id={hook.id} label={hook.label} state={hook.state} />}
            />
          </WebhookMenu>
        );
      })}
    </RecordList>
  );
}

export function Timers({ rows, rawPage, pageHref }: { rows: TimerRow[]; rawPage?: string; pageHref: (page: number) => string }) {
  const { shown, page, pages } = paged(rows, rawPage);
  return (
    <RecordList
      label="Timers"
      head={columns("Timer", TIMER_ACTION)}
      footer={
        <ListFooter
          page={page}
          pages={pages}
          perPage={PER_PAGE}
          total={rows.length}
          noun={rows.length === 1 ? "timer" : "timers"}
          href={pageHref}
        />
      }
    >
      {shown.map((timer) => {
        const cron = timer.config.cron;
        const when = cronToEnglish(cron);
        const href = `${BASE}/timers/${timer.id}`;
        return (
          <TimerMenu key={timer.id} id={timer.id} label={timer.label} state={timer.state} href={href} cron={cron}>
            <RecordRow
              href={href}
              icon={<Icons.Timer />}
              title={timer.label}
              muted={timer.state !== "live"}
              meta={when === cron ? `At ${cron} (UTC)` : when.charAt(0).toUpperCase() + when.slice(1)}
              cells={[
                { node: <Does kind={timer.config.outcome.kind} />, className: DOES },
                { node: <StateIcon state={timer.state} />, className: STATE },
              ]}
              actionClassName={TIMER_ACTION}
              action={<TimerActions id={timer.id} label={timer.label} state={timer.state} />}
            />
          </TimerMenu>
        );
      })}
    </RecordList>
  );
}
