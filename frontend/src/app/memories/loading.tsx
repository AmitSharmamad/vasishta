import { PageSkeleton } from "@/components/app/page-skeleton";

export default function Loading() {
  return <PageSkeleton title="Memories" shape="records" toolbar={{ chips: 3 }} />;
}
