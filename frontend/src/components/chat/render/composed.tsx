"use client";

// An answer that draws: its prose, then the UI its SpecStream lines build.
// The lines are compiled with json-render's own streaming compiler, one per
// push, so a bad line (a replace against a path that is not there) is skipped
// and every good one still lands — the block grows as the answer streams and
// is rebuilt the same way from a saved transcript. Loaded only when an answer
// carries patch lines (message.tsx decides from split.ts), so the chat bundle
// stays lean for the answers that are prose alone.
import { useMemo, useState } from "react";
import { createSpecStreamCompiler, type Spec } from "@json-render/core";
import { JSONUIProvider, Renderer, createStateStore } from "@json-render/react";
import { Prose } from "@/components/vasishta/markdown";
import { registry } from "./registry";
import { RenderAnswer, RenderLive, RenderSession } from "./session";

function compile(patches: string[]): Spec {
  const compiler = createSpecStreamCompiler<Spec>({ elements: {} });
  for (const line of patches) {
    try {
      compiler.push(line + "\n");
    } catch {
      /* a patch against a missing path — the rest still draw */
    }
  }
  return compiler.getResult();
}

/** The spec as drawn: as written when its root names an element; when the
 *  root names nothing there (a model that wrote /root "page" and then named
 *  its element otherwise), every element no other element holds, in the
 *  order written — one as the root, several stacked — so a slip in the root
 *  never hides what the answer drew. */
function rooted(spec: Spec): Spec {
  const elements = spec.elements ?? {};
  if (typeof spec.root === "string" && spec.root in elements) return spec;
  const held = new Set(Object.values(elements).flatMap((e) => e.children ?? []));
  const tops = Object.keys(elements).filter((id) => !held.has(id));
  if (tops.length === 0) return spec;
  if (tops.length === 1) return { ...spec, root: tops[0]! };
  const root = "answer-stack";
  return { ...spec, root, elements: { ...elements, [root]: { type: "Stack", props: {}, children: tops } } };
}

/** An element whose type the catalog does not know: the type name, dimmed,
 *  so a drift between what the model read and what the chat draws is visible. */
function Unknown({ element }: { element: { type: string } }) {
  return (
    <span className="font-mono text-xs text-muted-foreground">
      {element.type}?
    </span>
  );
}

let answers = 0;

export function Composed({
  prose,
  patches,
  live,
  sessionId,
}: {
  prose: string;
  patches: string[];
  live?: boolean;
  sessionId?: string;
}) {
  // This answer's id for the components it draws: one per mount, so a
  // component the renderer remounts while the answer streams is still one
  // component to them, and the same component in a later answer is another.
  const [answer] = useState(() => `answer-${++answers}`);
  const key = patches.join("\n");
  const spec = useMemo(() => rooted(compile(patches)), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const stateKey = JSON.stringify(spec.state ?? {});
  // Controlled store, remade when the spec's state changes, so a /state patch
  // that lands mid-stream reaches the bound props.
  const store = useMemo(() => createStateStore(spec.state ?? {}), [stateKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const drawable = typeof spec.root === "string" && spec.root in spec.elements;
  return (
    <>
      {prose ? (
        <Prose
          source={prose}
          size="answer"
          live={live && !drawable}
          sessionId={sessionId}
        />
      ) : null}
      {drawable ? (
        <div className="my-3 flex flex-col gap-3">
          <RenderSession.Provider value={sessionId ?? null}>
            <RenderAnswer.Provider value={answer}>
              <RenderLive.Provider value={Boolean(live)}>
                <JSONUIProvider registry={registry} store={store}>
                  <Renderer
                    spec={spec}
                    registry={registry}
                    loading={live}
                    fallback={Unknown}
                  />
                </JSONUIProvider>
              </RenderLive.Provider>
            </RenderAnswer.Provider>
          </RenderSession.Provider>
        </div>
      ) : null}
    </>
  );
}
