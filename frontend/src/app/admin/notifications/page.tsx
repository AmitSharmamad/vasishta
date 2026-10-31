// The notifications leaf — what the agent's server has told the user, one
// message per event, as a web inbox. A server leaf: it reads the unread
// messages (GET /notifications) or everything (GET /notifications/all) and
// hands them to the client <NotificationsConsole/>, which owns the one write
// (read). Decisions no longer live here — the agent asks in the chat.
//
// The top filter rides the URL (?state=), so the leaf stays a server component
// and each chip is one read of the server — never a fetch-everything-then-filter.
import type { Metadata } from "next";
import { AgentError, listNotifications, type NotificationRow } from "@/lib/agent";
import { Page, PageBody, PageHeader } from "@/components/app/page";
import { FilterChips } from "@/components/vasishta/filter-chips";
import { NotificationsConsole } from "@/components/vasishta/notifications-console";

export const metadata: Metadata = {
  title: "Notifications · Vasishta",
  description: "Every message the agent has for you, newest first; unread until you read it.",
};

// The inbox is live state; never prerender or cache this leaf.
export const dynamic = "force-dynamic";

// Everything grows unbounded (the server returns every row) — cap the read log
// so a long-lived loop's history never floods the leaf. Unread is never capped.
const HISTORY_LIMIT = 100;

const FILTERS = [
  { value: "all", label: "All" },
  { value: "unread", label: "Unread" },
  { value: "read", label: "Read" },
] as const;
export type FilterValue = (typeof FILTERS)[number]["value"];

type Ctx = { searchParams: Promise<{ state?: string }> };

export default async function NotificationsPage({ searchParams }: Ctx) {
  const { state } = await searchParams;
  const active: FilterValue = FILTERS.some((f) => f.value === state) ? (state as FilterValue) : "all";

  let unread: NotificationRow[] = [];
  let read: NotificationRow[] = [];
  let note: string | null = null;
  try {
    if (active === "unread") {
      unread = await listNotifications("unread");
    } else {
      const all = await listNotifications("all");
      unread = all.filter((n) => n.read_at === null);
      read = all.filter((n) => n.read_at !== null);
    }
  } catch (error) {
    note = error instanceof AgentError ? error.message : "the notifications are unavailable";
  }
  const history = read.slice(0, HISTORY_LIMIT);

  const showUnread = active !== "read";
  const showHistory = active !== "unread";
  const counts: string[] = [];
  if (showUnread) counts.push(`${unread.length} unread`);
  if (showHistory) {
    const n = read.length > history.length ? `latest ${history.length}` : String(read.length);
    counts.push(`${n} read`);
  }
  const description = note ? "What the agent has told you" : counts.join(", ");

  return (
    <Page>
      <PageHeader
        title="Notifications"
        description={description}
        toolbar={
          <FilterChips
            options={FILTERS}
            active={active}
            href={(v) => (v === "all" ? "/admin/notifications" : `?state=${v}`)}
          />
        }
      />
      <PageBody>
        <NotificationsConsole
          unread={unread}
          history={history}
          historyTruncated={read.length > history.length}
          filter={active}
          note={note}
        />
      </PageBody>
    </Page>
  );
}
