import { Bar, PageSkeleton } from "@/components/app/page-skeleton";

export default function Loading() {
  return <PageSkeleton title={<Bar className="h-4 w-56 align-middle" />} shape="chat" />;
}
