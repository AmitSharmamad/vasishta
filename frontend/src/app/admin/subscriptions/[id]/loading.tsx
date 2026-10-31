import { PageSkeleton } from "@/components/app/page-skeleton";

export default function Loading() {
  return <PageSkeleton title="Webhook" shape="events" back={{ href: "/admin/subscriptions", label: "Subscriptions" }} />;
}
