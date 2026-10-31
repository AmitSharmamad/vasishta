"use client";

// A render call drawn: the call's arguments are json-render's spec, so the
// same renderer and registry that draw the side panel draw the tree here,
// in the transcript where the call sits. Loaded only for a render entry, so
// the chat bundle stays lean for the turns that draw nothing.
import { useMemo } from "react";
import type { Spec } from "@json-render/core";
import { JSONUIProvider, Renderer, createStateStore } from "@json-render/react";
import { registry } from "./registry";
import { RenderLive, RenderPlace, RenderSession } from "./session";

/** An element whose type the catalog does not know: the type name, dimmed,
 *  so a drift between what the model read and what the chat draws is visible. */
function Unknown({ element }: { element: { type: string } }) {
  return <span className="font-mono text-xs text-muted-foreground">{element.type}?</span>;
}

/** The spec inside a render call's arguments, or null when it has no shape. */
export function specOf(args: unknown): Spec | null {
  if (args === null || typeof args !== "object") return null;
  const { root, elements } = args as { root?: unknown; elements?: unknown };
  if (typeof root !== "string" || elements === null || typeof elements !== "object" || Array.isArray(elements)) return null;
  return { root, elements: elements as Spec["elements"] };
}

export function Drawing({ spec, session, live }: { spec: Spec; session?: string; live?: boolean }) {
  const store = useMemo(() => createStateStore({}), []);
  return (
    <div className="my-1 flex flex-col gap-3">
      <RenderSession.Provider value={session ?? null}>
        <RenderLive.Provider value={Boolean(live)}>
          <RenderPlace.Provider value="answer">
            <JSONUIProvider registry={registry} store={store}>
              <Renderer spec={spec} registry={registry} fallback={Unknown} />
            </JSONUIProvider>
          </RenderPlace.Provider>
        </RenderLive.Provider>
      </RenderSession.Provider>
    </div>
  );
}
