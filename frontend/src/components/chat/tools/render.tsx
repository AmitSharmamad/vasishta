"use client";

// The components tool only discovers — it lists what the chat can draw, or
// the matches for a few words, each with its props schema; the drawing itself
// is a render call, drawn where it sits (render/drawing.tsx). So the card is
// a catalog: names with their one line, and for a match its props as a
// signature table read off the JSON Schema.
import { Band, Empty, plural } from "./kit";
import type { ComponentsResult, ComponentRow } from "./types";

/** A JSON Schema object's properties as rows: name, type, required, description. */
function propsOf(schema: ComponentRow["props"]): { name: string; type: string; required: boolean; description: string }[] {
  if (!schema || typeof schema !== "object") return [];
  const s = schema as { properties?: Record<string, Record<string, unknown>>; required?: string[] };
  const required = new Set(s.required ?? []);
  return Object.entries(s.properties ?? {}).map(([name, p]) => ({
    name,
    type: typeof p.type === "string" ? p.type : Array.isArray(p.enum) ? p.enum.map(String).join(" | ") : Array.isArray(p.anyOf) ? "any" : "object",
    required: required.has(name),
    description: typeof p.description === "string" ? p.description : "",
  }));
}

export function ComponentsList({ result }: { result: ComponentsResult }) {
  if (result.components.length === 0) return <Empty>No component matches those words.</Empty>;
  const described = result.components.some((c) => c.props !== undefined);
  if (!described) {
    return (
      <Band title={<span>{plural(result.count, "component")}</span>}>
        <dl className="grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-4 gap-y-1 text-ui leading-5">
          {result.components.map((c) => (
            <div key={c.name} className="contents">
              <dt className="font-mono text-foreground">{c.name}</dt>
              <dd className="text-muted-foreground">{c.description}</dd>
            </div>
          ))}
        </dl>
      </Band>
    );
  }
  return (
    <>
      {result.components.map((c) => (
        <Band
          key={c.name}
          title={
            <span className="font-mono text-foreground">
              {c.name}
              {c.children ? <span className="ml-1.5 text-xs text-faint">children</span> : null}
            </span>
          }
          aside={c.description ? <span className="truncate">{c.description}</span> : null}
        >
          <dl className="grid grid-cols-[auto_auto_1fr] gap-x-4 gap-y-1.5 text-ui leading-5">
            {propsOf(c.props).map((p) => (
              <div key={p.name} className="contents">
                <dt className="font-mono text-foreground">
                  {p.name}
                  {p.required ? null : <span className="text-faint">?</span>}
                </dt>
                <dd className="font-mono text-xs leading-5 text-paused">{p.type}</dd>
                <dd className="text-muted-foreground">{p.description}</dd>
              </div>
            ))}
          </dl>
        </Band>
      ))}
    </>
  );
}
