"use client";

// The side panel's content: the open file — or the open element, an embedded
// document — drawn by its view's entry in the registry, so a component is one
// component wherever it shows. For a file the element is the component the
// opener named (the chip's by the file's own type, or an app's) over the
// file's staged path and label; a file no component shows says so.
import { Icons } from "@/lib/icons";
import type { Attachment } from "@/lib/chat-stream";
import type { Element } from "@/lib/viewer";
import { registry } from "./registry";
import { RenderPlace, RenderSession } from "./session";

function NoView() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-4 py-12 text-center">
      <Icons.FileText className="size-8 text-muted-foreground" aria-hidden />
      <p className="text-sm text-muted-foreground">
        No viewer for this file type — download it to open it elsewhere.
      </p>
    </div>
  );
}

export function PanelView({
  session,
  file,
  element = null,
  view,
  label,
}: {
  session: string;
  file: Attachment | null;
  element?: Element | null;
  view: string | null;
  label?: string;
}) {
  const open: Element | null = element
    ? element
    : view && file
      ? { type: view, props: { path: file.staged_file, name: label ?? file.name } }
      : null;
  const draw = open ? registry[open.type] : undefined;
  if (!open || !draw) return <NoView />;
  return (
    <RenderSession.Provider value={session}>
      <RenderPlace.Provider value="panel">
        <div className="flex min-h-0 flex-1 flex-col">{draw(open.props)}</div>
      </RenderPlace.Provider>
    </RenderSession.Provider>
  );
}
