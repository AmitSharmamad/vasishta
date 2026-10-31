// The two kinds of standing trigger over the list: Webhooks, which something
// arrives through, and Timers, which the clock fires. Each is its own URL
// (`kind`), so they are link tabs (NavTabs), not a tablist: a filter or a page
// stays within the kind and the back button walks the history.
import { NavTabs } from "@/components/app/nav-tabs";

export type Kind = "webhooks" | "timers";

export function SubscriptionTabs({
  kind,
  counts,
  href,
}: {
  kind: Kind;
  counts: Record<Kind, number>;
  /** The list's href for a kind, keeping the filter and dropping the page. */
  href: Record<Kind, string>;
}) {
  return (
    <NavTabs
      label="Kind"
      tabs={[
        { href: href.webhooks, label: "Webhooks", meta: counts.webhooks, current: kind === "webhooks" },
        { href: href.timers, label: "Timers", meta: counts.timers, current: kind === "timers" },
      ]}
    />
  );
}
