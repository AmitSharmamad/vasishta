"use client";

// The chat's own preferences on the settings page: how the transcript reads.
// They live in this browser (lib/prefs.ts, localStorage), so every switch
// takes effect at once in any open chat, with nothing sent to the agent.
// Above the switches, a labelled preview: one sample turn of a chat drawn the
// way the switches set it. Pointing at a switch lights the part it governs
// (or a dashed slot where it would be, when off); flipping it makes the part
// arrive or leave, so each switch shows what it does.
import { useState } from "react";
import { Icons } from "@/lib/icons";
import { cn } from "@/lib/utils";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { setPref, usePrefs, type Prefs } from "@/lib/prefs";

type Part = "thinking" | "tools" | "thoughts";

function Row({
  id,
  label,
  description,
  checked,
  onChange,
  onPoint,
  disabled = false,
}: {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  onChange: (on: boolean) => void;
  /** Pointing at the row (hover or focus) lights its part of the preview. */
  onPoint: (on: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div
      className="flex items-center justify-between gap-4 py-3"
      onMouseEnter={() => onPoint(true)}
      onMouseLeave={() => onPoint(false)}
      onFocus={() => onPoint(true)}
      onBlur={() => onPoint(false)}
    >
      <div className="min-w-0">
        <Label htmlFor={id}>{label}</Label>
        <p id={`${id}-hint`} className="mt-1 text-ui text-muted-foreground">
          {description}
        </p>
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} disabled={disabled} aria-describedby={`${id}-hint`} />
    </div>
  );
}

/** A part of the preview: lit while its switch is pointed at; when the switch
 *  is off and pointed at, a dashed slot shows where it would be. */
function Slot({ lit, shown, children, className }: { lit: boolean; shown: boolean; children: React.ReactNode; className?: string }) {
  if (!shown) {
    return lit ? (
      <span className="rise rounded-md border border-dashed border-line/60 px-3 py-2 text-xs text-faint">Hidden in your chats</span>
    ) : null;
  }
  return (
    <div className={cn("rounded-md transition-[background-color,box-shadow] duration-200", lit && "bg-wash ring-1 ring-foreground/25", className)}>
      {children}
    </div>
  );
}

/** One sample turn of a chat, drawn the way the switches set it. Decorative
 *  for a screen reader: the switches themselves say what they do. */
function Preview({ prefs, lit }: { prefs: Prefs; lit: Part | null }) {
  const agent = prefs.view === "agent";
  return (
    <div aria-hidden className="rounded-lg border border-border bg-inset/60 px-4 pt-3 pb-4">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-xs font-medium text-muted-foreground">Preview</span>
        <span className="text-xs text-faint">A sample chat</span>
      </div>
      <div className="flex gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-2 text-ui">
          <span className="self-end rounded-xl bg-secondary px-3 py-2 text-foreground">Refund order 4417</span>
          <Slot lit={lit === "thinking"} shown={prefs.showThinking} className="-mx-2 px-2 py-1">
            <p key="thinking" className="rise text-muted-foreground">
              Thought for 2s: the charge for 4417 is on Stripe.
            </p>
          </Slot>
          <Slot lit={lit === "tools"} shown={prefs.showTools} className="-mx-2 px-2 py-1">
            {agent ? (
              <div key="call-agent" className="swap-in rounded-md bg-field px-3 py-2 font-mono text-xs leading-5">
                <span className="text-foreground">stripe.post_refunds</span>
                <span className="text-muted-foreground">({"{"}&quot;charge&quot;: &quot;ch_3PqL&quot;{"}"})</span>
                <span className="block text-muted-foreground">→ {"{"}&quot;status&quot;: &quot;succeeded&quot;{"}"}</span>
              </div>
            ) : (
              <div key="call-human" className="swap-in flex items-center gap-2 text-muted-foreground">
                <Icons.Rest className="size-3.5 shrink-0" />
                <span>
                  Refunded a charge on <span className="text-foreground">Stripe</span>
                </span>
                <Icons.Check className="size-3.5 shrink-0 text-success" />
              </div>
            )}
          </Slot>
          <p className="text-foreground">Done. Ana Ruiz gets $42.00 back in 5 to 10 days.</p>
        </div>
        {prefs.showThoughts || lit === "thoughts" ? (
          <div
            key="thoughts"
            className={cn(
              "rise hidden w-24 shrink-0 flex-col gap-2 rounded-md border-l border-border p-2 transition-[background-color,box-shadow] duration-200 sm:flex",
              lit === "thoughts" && (prefs.showThoughts ? "bg-wash ring-1 ring-foreground/25" : "border border-dashed border-line/60"),
            )}
          >
            <span className="text-xs text-muted-foreground">{prefs.showThoughts ? "Tool of Thoughts" : "Hidden"}</span>
            {prefs.showThoughts ? (
              <>
                <span className="h-1.5 w-full rounded-full bg-wash">
                  <span className="block h-full w-1/3 rounded-full bg-muted-foreground" />
                </span>
                <span className="h-1.5 w-16 rounded-full bg-wash" />
                <span className="h-1.5 w-12 rounded-full bg-wash" />
              </>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function ChatPrefs() {
  const prefs = usePrefs();
  const [lit, setLit] = useState<Part | null>(null);
  const point = (part: Part) => (on: boolean) => setLit(on ? part : null);
  return (
    // The preview is a picture, so it keeps a frame; the switches stand on the page, no box around them.
    <div className="flex flex-col gap-4">
      <Preview prefs={prefs} lit={lit} />
      <div className="flex flex-col">
        <Row
          id="pref-thinking"
          label="Thinking"
          description="Show the agent's reasoning between messages."
          checked={prefs.showThinking}
          onChange={(on) => setPref("showThinking", on)}
          onPoint={point("thinking")}
        />
        <Row
          id="pref-tools"
          label="Tool calls"
          description="Show each call the agent makes."
          checked={prefs.showTools}
          onChange={(on) => setPref("showTools", on)}
          onPoint={point("tools")}
        />
        <Row
          id="pref-agent-view"
          label="Agent view"
          description="Show calls as the model sees them: raw input and output."
          checked={prefs.view === "agent"}
          onChange={(on) => setPref("view", on ? "agent" : "human")}
          onPoint={point("tools")}
        />
        <Row
          id="pref-thoughts"
          label="Tool of Thoughts"
          description="Keep the steps the agent took open beside chats that ran a tool."
          checked={prefs.showThoughts}
          onChange={(on) => setPref("showThoughts", on)}
          onPoint={point("thoughts")}
        />
        <Row
          id="pref-open-files"
          label="Open files"
          description="Open a file the agent makes in its viewer as soon as it is made."
          checked={prefs.openFiles}
          onChange={(on) => setPref("openFiles", on)}
          onPoint={() => setLit(null)}
        />
        <Row
          id="pref-desktop"
          label="Desktop"
          description="Chats open on the desktop, with the rest of the app as windows. Always on for now."
          checked={prefs.desktop}
          onChange={() => {}}
          onPoint={() => setLit(null)}
          disabled
        />
      </div>
    </div>
  );
}
