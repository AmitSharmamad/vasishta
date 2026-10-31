"use client";

// The side panel's content: the open file — or the open element, a document
// embed an answer drew — as a one-element spec, drawn by the same renderer
// and registry as an answer, so a component is one component wherever it
// shows. For a file the element is the component the opener named (an
// answer's, or the chip's by the file's own type) over the file's staged path
// and label; a file no component shows says so.
import { useMemo } from "react";
import { Icons } from "@/lib/icons";
import type { Spec } from "@json-render/core";
import { JSONUIProvider, Renderer, createStateStore } from "@json-render/react";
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
  const spec = useMemo<Spec | null>(() => {
    const open = element
      ? element
      : view && file
        ? {
            type: view,
            props: { path: file.staged_file, name: label ?? file.name },
          }
        : null;
    return open
      ? { root: "open", elements: { open: { ...open, children: [] } } }
      : null;
  }, [element, view, file, label]);
  const store = useMemo(() => createStateStore({}), []);
  if (!spec) return <NoView />;
  return (
    <RenderSession.Provider value={session}>
      <RenderPlace.Provider value="panel">
        <JSONUIProvider registry={registry} store={store}>
          <div className="flex min-h-0 flex-1 flex-col">
            <Renderer spec={spec} registry={registry} fallback={NoView} />
          </div>
        </JSONUIProvider>
      </RenderPlace.Provider>
    </RenderSession.Provider>
  );
}
