import { PageSkeleton } from "@/components/app/page-skeleton";

export default function Loading() {
  return <PageSkeleton title="Timer" shape="events" back={{ href: "/admin/subscriptions?kind=timers", label: "Subscriptions" }} />;
}
