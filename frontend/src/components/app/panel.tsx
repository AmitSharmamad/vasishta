// The framed surface for anything that isn't a table, a row list or a facts
// grid — a form, a preview, a block of controls. Same card, same edge, same
// light as `DataTable` / `RowList` / `Facts`, so every section of a leaf sits
// on one kind of surface.
import { cn } from "@/lib/utils";

export function Panel({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div
      data-slot="panel"
      className={cn("rounded-lg border border-border bg-card px-4 py-4 shadow-card sm:px-5 sm:py-5", className)}
    >
      {children}
    </div>
  );
}
