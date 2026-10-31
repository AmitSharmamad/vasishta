import { PageSkeleton } from "@/components/app/page-skeleton";

export default function Loading() {
  return <PageSkeleton title="Services" shape="records" toolbar={{ chips: 4 }} />;
}
