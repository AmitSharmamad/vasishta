"use client";

// A window's side pane: the window's own content on the left and, when there
// is something to show, a pane on the right that the user drags wider or
// narrower by the line between them. Every desktop window with a side pane
// draws it through here, so they all resize the same way.
import type { ReactNode } from "react";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";

export function SidePane({ children, side, label }: { children: ReactNode; side: ReactNode; label: string }) {
  return (
    <ResizablePanelGroup orientation="horizontal" className="min-h-0">
      <ResizablePanel minSize={240} className="flex min-h-0 min-w-0 flex-col">
        {children}
      </ResizablePanel>
      {side ? (
        <>
          <ResizableHandle />
          <ResizablePanel defaultSize="30" minSize={220} maxSize="70" className="flex min-h-0 flex-col">
            <aside aria-label={label} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto bg-card p-4 text-ui">
              {side}
            </aside>
          </ResizablePanel>
        </>
      ) : null}
    </ResizablePanelGroup>
  );
}
