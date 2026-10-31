"use client";

// The service's side panel over the Services list. The open service rides the
// URL (`?open=<slug>`), so the panel is linkable and Back closes it; closing
// replaces the address with the list's own, which unmounts it. The body is
// rendered on the server and handed in whole — this shell only frames it:
// the header (mark, name, state, a link to its docs), the scrolling body,
// the footer (Uninstall on the left).
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

export function ServiceSheet({
  title,
  meta,
  footer,
  closeHref,
  children,
}: {
  title: React.ReactNode;
  /** The line under the name: its state, its kind, its docs. */
  meta: React.ReactNode;
  footer?: React.ReactNode;
  /** The list's own address, without `open`. */
  closeHref: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(true);
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) router.replace(closeHref, { scroll: false });
      }}
    >
      <SheetContent side="right" className="w-full gap-0 bg-card sm:max-w-xl">
        <SheetHeader className="gap-2 border-b border-border px-6 pt-6 pb-5">
          <SheetTitle className="flex items-center gap-3 pr-8 text-lg font-medium">{title}</SheetTitle>
          <SheetDescription asChild>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-ui text-muted-foreground">{meta}</div>
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer ? (
          <div className="flex items-center gap-2 border-t border-border px-6 py-3">{footer}</div>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
