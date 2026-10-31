"use client";

// The install or uninstall the chat is running, as the desktop's own window:
// it opens when the call's first service starts, a bar fills service by
// service, Details opens the log, and it ends listing what was refused with
// the reason, in the desktop's dialog frame (dialog-window.tsx). Neither can
// be stopped halfway, so while it runs the only way out is Hide, which leaves
// a bar with its count in the top bar (InstallPill).
import { useEffect, useRef, useState } from "react";
import type { Install } from "@/lib/installs";
import { Icons } from "@/lib/icons";
import { Mark } from "@/lib/marks";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { DialogWindow } from "./dialog-window";

/** The window's words, by the call it shows. */
const WORDS = {
  install: { title: "Install services", ing: "Installing", ed: "installed", Ed: "Installed" },
  uninstall: { title: "Uninstall services", ing: "Uninstalling", ed: "uninstalled", Ed: "Uninstalled" },
};

/** What the steps add up to: how many ended, how each ended, which runs now. */
function tally(install: Install) {
  const steps = [...install.steps].sort((a, b) => a.index - b.index);
  const total = steps[0]?.total ?? 0;
  const refused = steps.filter((s) => s.state === "refused");
  const ended = steps.filter((s) => s.state !== "started").length;
  const now = steps.find((s) => s.state === "started") ?? null;
  return { steps, total, refused, ended, ok: ended - refused.length, now, done: install.done || (total > 0 && ended === total) };
}

export function InstallWindow({ install, onHide, onClose }: { install: Install; onHide: () => void; onClose: () => void }) {
  const words = WORDS[install.tool];
  const { steps, total, refused, ended, ok, now, done } = tally(install);
  const [details, setDetails] = useState(false);
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [steps.length, ended, details]);

  return (
    <DialogWindow
      title={words.title}
      mark={<Mark slug={(now ?? steps[0])?.name ?? "service"} />}
      head={done ? `${words.Ed} ${ok} of ${total} services` : `${words.ing} ${total} services`}
      sub={
        <span className="block truncate">
          {done ? (
            refused.length ? `${refused.length} refused. Each one's reason is below.` : `All ${total} ${words.ed}.`
          ) : (
            <>
              {words.ing} <span className="font-medium text-foreground">{now?.name ?? "…"}</span>…
            </>
          )}
        </span>
      }
      onHide={onHide}
      onClose={onClose}
      closes={done}
      foot={done ? <Button onClick={onClose}>Close</Button> : <Button variant="secondary" onClick={onHide}>Hide</Button>}
    >
      <div>
        <div
          role="progressbar"
          aria-label={`Services ${words.ed}`}
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={ended}
          className="h-2 overflow-hidden rounded-full bg-field ring-1 ring-border"
        >
          <span
            className={cn("block h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none", done ? "bg-success" : "bg-foreground")}
            style={{ width: `${total ? (ended / total) * 100 : 0}%` }}
          />
        </div>
        <p className="mt-1.5 flex justify-between gap-3 text-xs text-muted-foreground tabular-nums">
          <span>
            {ended} of {total}
          </span>
          <span>
            {ok} {words.ed} · <span className={cn(refused.length && "text-danger")}>{refused.length} refused</span>
          </span>
        </p>
      </div>

      {done && refused.length ? (
        <ul className="flex flex-col gap-1.5">
          {refused.map((s) => (
            <li key={s.name} className="flex min-w-0 items-baseline gap-2.5 rounded-md bg-wash px-2.5 py-2 text-ui">
              <span className="shrink-0 font-medium">{s.name}</span>
              <span className="min-w-0 text-muted-foreground">{s.message ?? s.refusal}</span>
            </li>
          ))}
        </ul>
      ) : null}

      <Button
        variant="ghost"
        size="xs"
        aria-expanded={details}
        aria-controls="install-window-log"
        onClick={() => setDetails((d) => !d)}
        className="-ml-2 self-start text-muted-foreground"
      >
        <Icons.Disclose className={cn("transition-transform motion-reduce:transition-none", details && "rotate-180")} />
        Details
      </Button>
      {details ? (
        <div
          ref={log}
          id="install-window-log"
          className="h-44 shrink-0 overflow-auto rounded-md bg-field px-3 py-2.5 font-mono text-xs leading-6 whitespace-pre text-muted-foreground ring-1 ring-border"
        >
          {steps.map((s) =>
            s.state === "started" ? (
              <div key={s.name} className="text-foreground">
                {words.ing} {s.name}…
              </div>
            ) : s.state === "refused" ? (
              <div key={s.name}>
                <span className="text-danger">✕</span> {s.name} refused: {s.message ?? s.refusal}
              </div>
            ) : (
              <div key={s.name}>
                <span className="text-success">✓</span> {s.name} {words.ed}
              </div>
            ),
          )}
        </div>
      ) : null}
    </DialogWindow>
  );
}

/** A hidden install in the top bar: its count and a small bar; a click shows the window again. */
export function InstallPill({ install, onShow }: { install: Install; onShow: () => void }) {
  const words = WORDS[install.tool];
  const { total, ended, ok, done } = tally(install);
  return (
    <Button variant="ghost" size="xs" onClick={onShow} className="shrink-0 gap-2 rounded-full bg-wash px-2.5">
      <Icons.Services />
      <span className="tabular-nums">{done ? `${words.Ed} ${ok} of ${total}` : `${words.ing} ${ended} of ${total}`}</span>
      <span className="h-1 w-12 overflow-hidden rounded-full bg-wash">
        <span className={cn("block h-full rounded-full", done ? "bg-success" : "bg-foreground")} style={{ width: `${total ? (ended / total) * 100 : 0}%` }} />
      </span>
    </Button>
  );
}
