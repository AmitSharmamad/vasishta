import { PageSkeleton } from "@/components/app/page-skeleton";

export default function Loading() {
  return <PageSkeleton title="Run review" shape="detail" back={{ href: "/chat/new", label: "Chat" }} />;
}
