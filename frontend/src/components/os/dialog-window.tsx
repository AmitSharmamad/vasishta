"use client";

// The desktop's one dialog frame, centred over the chat: a title bar with Hide
// and Close, the mark and the question, what the dialog holds, and its buttons.
// The install window and every pause dialog wear it.
import type { ReactNode } from "react";
import { Icons } from "@/lib/icons";
import { Button } from "@/components/ui/button";

export function DialogWindow({
  title,
  mark,
  head,
  sub,
  onHide,
  onClose,
  closes = true,
  foot,
  children,
}: {
  title: string;
  mark: ReactNode;
  head: ReactNode;
  sub?: ReactNode;
  onHide: () => void;
  /** Close, when it differs from Hide; Hide when left out. */
  onClose?: () => void;
  /** Whether Close can be pressed now. */
  closes?: boolean;
  foot: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="pointer-events-none absolute inset-y-0 right-0 left-16 z-30 max-md:left-0">
      <section
        role="dialog"
        aria-labelledby="dialog-window-title"
        data-os-glass
        className="rise pointer-events-auto absolute top-1/2 left-1/2 flex max-h-[calc(100%-4rem)] w-[min(34rem,calc(100%-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl bg-card shadow-raised ring-1 ring-border"
      >
        <header className="grid h-10 shrink-0 grid-cols-[1fr_auto_1fr] items-center bg-wash/50 pr-2 pl-3 text-ui font-semibold shadow-[inset_0_-1px_0_0_var(--border)]">
          <span />
          <span id="dialog-window-title">{title}</span>
          <span className="flex justify-end gap-2">
            <Button variant="ghost" size="icon-xs" aria-label="Hide" onClick={onHide} className="rounded-full bg-wash">
              <Icons.Minimise />
            </Button>
            <Button variant="ghost" size="icon-xs" aria-label="Close" onClick={onClose ?? onHide} disabled={!closes} className="rounded-full bg-wash hover:bg-danger hover:text-foreground">
              <Icons.Close />
            </Button>
          </span>
        </header>

        {/* The question stays put; only what it holds scrolls. */}
        <div className="flex min-h-0 flex-col gap-4 px-5 pt-5 pb-4">
          <div className="flex shrink-0 items-center gap-3">
            <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-secondary [&_svg]:size-6">{mark}</span>
            <div className="min-w-0">
              <h2 className="type-h2 text-balance">{head}</h2>
              {sub ? <p className="text-ui text-muted-foreground">{sub}</p> : null}
            </div>
          </div>
          {children ? <div className="flex min-h-0 flex-col gap-4 overflow-y-auto">{children}</div> : null}
        </div>

        <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 px-5 pt-1 pb-4">{foot}</footer>
      </section>
    </div>
  );
}
