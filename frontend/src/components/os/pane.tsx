// The right half of a list window: the chosen record's name and standing, its
// body, and its actions at the foot, closing back to the list by its address.
// Services opens a service in it, and the Store a package.
import Link from "next/link";
import type { ReactNode } from "react";
import { Icons } from "@/lib/icons";
import { Button } from "@/components/ui/button";

export function Pane({
  title,
  meta,
  footer,
  body,
  close,
  label = "Service",
}: {
  title: ReactNode;
  meta?: ReactNode;
  footer?: ReactNode;
  body: ReactNode;
  /** The list's address with nothing open. */
  close: string;
  label?: string;
}) {
  return (
    <section aria-label={label} className="flex min-w-0 flex-1 flex-col bg-card shadow-[-1px_0_0_0_var(--border)]">
      <header className="flex items-start gap-3 border-b border-border px-6 pt-5 pb-4">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <h2 className="flex items-center gap-3 text-lg font-medium">{title}</h2>
          {meta ? <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-ui text-muted-foreground">{meta}</div> : null}
        </div>
        <Button variant="ghost" size="icon-sm" asChild>
          <Link href={close} aria-label="Close" scroll={false}>
            <Icons.Close />
          </Link>
        </Button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{body}</div>
      {footer ? <div className="flex items-center gap-2 border-t border-border px-6 py-3">{footer}</div> : null}
    </section>
  );
}
