import { PageSkeleton } from "@/components/app/page-skeleton";

export default function Loading() {
  return <PageSkeleton title="Subscriptions" shape="records" toolbar={{ tabs: true }} />;
}
