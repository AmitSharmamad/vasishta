// Streamed in while `GET /doc` is in flight — a paragraph's ragged right edge.
import { Page, PageBody, PageHeader } from "@/components/app/page";
import { Bar } from "@/components/app/page-skeleton";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const LINES = ["w-[92%]", "w-[78%]", "w-[85%]", "w-[60%]", "w-[88%]", "w-[70%]"];

export default function Loading() {
  return (
    <Page>
      <PageHeader title={<Bar className="h-5 w-64 align-middle" />} description="Reading the contract…" />
      <PageBody aria-busy>
        {/* The document's own measure, inside the column — as the page draws it. */}
        <div className="grid max-w-3xl gap-3">
          {LINES.map((width, i) => (
            <Skeleton key={i} className={cn("h-3", width)} />
          ))}
        </div>
      </PageBody>
    </Page>
  );
}
