"use client";

// The install or uninstall the chat is running, as the desktop's own window:
// it opens when the call's first service or package starts, a bar fills one
// by one, Details opens the log, and it ends listing what was refused with the
// reason, in the desktop's dialog frame (dialog-window.tsx). A batch that
// holds .agent packages ends with a row per name instead: what an install
// brought (a service, an app, or both, with Open and Connect), or what an
// uninstall took away, told by the packages installed (packages.ts) as the
// window opened. When it ends, the packages are read again, so the app grid
// and the spotlight follow. Neither can be stopped halfway, so while it runs
// the only way out is Hide, which leaves a bar with its count in the top bar
// (InstallPill). A clean end, with nothing refused and no package rows, closes
// itself after a beat.
import { useEffect, useRef, useState } from "react";
import type { AppRow } from "@/lib/agent";
import type { Installing } from "@/lib/chat-stream";
import type { Install } from "@/lib/installs";
import { Icons } from "@/lib/icons";
import { serviceHref } from "@/lib/gate";
import { Mark } from "@/lib/marks";
import { cn } from "@/lib/utils";
import { Working } from "@/components/motion";
import { Button } from "@/components/ui/button";
import { PACKAGES } from "./apps";
import { DialogWindow } from "./dialog-window";
import { useOpenHref } from "./open";
import { packagesChanged, usePackages } from "./packages";

/** The window's words, by the call it shows and whether its batch holds packages. */
function wordsOf(install: Install, packages: boolean) {
  const noun = packages ? "packages" : "services";
  return install.tool === "install"
    ? { noun, title: `Install ${noun}`, ing: "Installing", ed: "installed", Ed: "Installed" }
    : { noun, title: `Uninstall ${noun}`, ing: "Uninstalling", ed: "uninstalled", Ed: "Uninstalled" };
}

/** What the steps add up to: how many ended, how each ended, which runs now. */
function tally(install: Install) {
  const steps = [...install.steps].sort((a, b) => a.index - b.index);
  const total = steps[0]?.total ?? 0;
  const refused = steps.filter((s) => s.state === "refused");
  const ended = steps.filter((s) => s.state !== "started").length;
  const now = steps.find((s) => s.state === "started") ?? null;
  return { steps, total, refused, ended, ok: ended - refused.length, now, done: install.done || (total > 0 && ended === total) };
}

/** What an uninstall took with a name: a package's app and what it kept, or a service's. */
function removedOf(app: AppRow | undefined): string {
  return app ? "Its app left Apps, with everything Vasishta kept for it" : "Removed, with its documents, credential and webhooks";
}

/** What one installed package brought, in words. */
function broughtOf(step: Installing, app: AppRow | undefined): string {
  const service = (step.documents ?? 0) > 0;
  if (service && app) return `A service with ${step.documents} documents, and an app`;
  if (app) return app.opens.length ? `An app that opens ${app.opens.join(", ")}` : "An app";
  if (service) return `A service with ${step.documents} documents`;
  return "Installed";
}

export function InstallWindow({ install, onHide, onClose }: { install: Install; onHide: () => void; onClose: () => void }) {
  const go = useOpenHref();
  const { steps, total, refused, ended, ok, now, done } = tally(install);
  // The packages as they stand (an install's new ones once it ends), and as they stood when the window
  // opened (an uninstall's, which are gone by its end).
  const live = new Map(usePackages().map((row) => [row.name, row]));
  const [before] = useState(() => live);
  const rowsOf = install.tool === "install" ? install.packages : steps.some((s) => before.has(s.name));
  const words = wordsOf(install, rowsOf);
  useEffect(() => {
    if (done) packagesChanged();
  }, [done]);
  const [details, setDetails] = useState(false);
  const log = useRef<HTMLDivElement>(null);
  // A clean end has nothing left to read or act on, so it closes itself after a
  // beat: nothing refused, no package rows, and the log not opened. The latest
  // onClose through a ref, so the desktop re-rendering does not restart the wait.
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  const clean = done && refused.length === 0 && !rowsOf && !details;
  useEffect(() => {
    if (!clean) return;
    const timer = setTimeout(() => close.current(), 2000);
    return () => clearTimeout(timer);
  }, [clean]);
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [steps.length, ended, details]);

  return (
    <DialogWindow
      title={words.title}
      mark={rowsOf ? install.tool === "uninstall" ? <Icons.Uninstall /> : <Icons.Install /> : <Mark slug={(now ?? steps[0])?.name ?? "service"} />}
      head={done ? `${words.Ed} ${ok} of ${total} ${words.noun}` : `${words.ing} ${total} ${words.noun}`}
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
          aria-label={`${words.noun} ${words.ed}`}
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
        <p className="mt-2 flex justify-between gap-3 text-xs text-muted-foreground tabular-nums">
          <span>
            {ended} of {total}
          </span>
          <span>
            {ok} {words.ed} · <span className={cn(refused.length && "text-danger")}>{refused.length} refused</span>
          </span>
        </p>
      </div>

      {rowsOf && steps.length ? (
        <ul className="flex flex-col gap-2">
          {steps.map((s) => {
            const removing = install.tool === "uninstall";
            const app = removing ? before.get(s.name) : live.get(s.name);
            const installed = s.state === "installed" || s.state === "removed";
            const bad = s.state === "refused";
            const outcome = installed ? (removing ? removedOf(app) : broughtOf(s, app)) : undefined;
            return (
              <li key={s.name} title={outcome} className="flex min-h-14 max-md:flex-wrap min-w-0 items-center gap-3 rounded-md bg-wash px-3 py-2 text-ui">
                <Logo name={s.name} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="flex items-baseline gap-2">
                    <span className="truncate font-medium">{s.name}</span>
                    {app?.version ? <span className="font-mono text-xs text-faint">{app.version}</span> : null}
                  </span>
                  {bad ? <span className="font-mono text-xs break-words text-danger">{s.message ?? s.refusal}</span> : null}
                  {outcome ? <span className="hidden text-xs text-muted-foreground [@media(hover:none)]:block">{outcome}</span> : null}
                </span>
                {installed ? (
                  <Icons.Check role="img" aria-label={words.Ed} className="size-4 shrink-0 text-success" />
                ) : bad ? (
                  <Icons.Error role="img" aria-label="Refused" className="size-4 shrink-0 text-danger" />
                ) : (
                  <Working label={words.ing} />
                )}
                {/* On a phone the buttons take their own line, so the name keeps its room. */}
                <span className="contents max-md:not-empty:flex max-md:not-empty:basis-full max-md:not-empty:justify-end max-md:not-empty:gap-2">
                  {installed && !removing && app?.entry ? (
                    <Button variant="outline" size="sm" onClick={() => go(`/apps/${encodeURIComponent(s.name)}`)}>
                      Open
                    </Button>
                  ) : null}
                  {installed && !removing && (s.documents ?? 0) > 0 ? (
                    <Button variant="outline" size="sm" onClick={() => go(serviceHref(s.name))}>
                      Connect
                    </Button>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
      ) : done && refused.length ? (
        <ul className="flex flex-col gap-2">
          {refused.map((s) => (
            <li key={s.name} className="flex min-w-0 items-baseline gap-2 rounded-md bg-wash px-2 py-2 text-ui">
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
          className="h-44 shrink-0 overflow-auto rounded-md bg-field px-3 py-2 font-mono text-xs leading-6 whitespace-pre text-muted-foreground ring-1 ring-border"
        >
          {steps.map((s) =>
            s.state === "started" ? (
              <div key={s.name} className="text-foreground">
                {words.ing} {s.name}…
              </div>
            ) : s.state === "refused" ? (
              <div key={s.name}>
                <Icons.Error aria-hidden className="inline size-3.5 align-[-0.125em] text-danger" /> {s.name} refused: {s.message ?? s.refusal}
              </div>
            ) : (
              <div key={s.name}>
                <Icons.StateOk aria-hidden className="inline size-3.5 align-[-0.125em] text-success" /> {s.name} {words.ed}
              </div>
            ),
          )}
        </div>
      ) : null}
    </DialogWindow>
  );
}

/** What a row installs, by its own glyph (apps.ts PACKAGES) or its brand's mark. */
function Logo({ name }: { name: string }) {
  const Own = PACKAGES[name];
  return (
    <span data-app-icon data-app={name} aria-hidden className="grid size-8 shrink-0 place-items-center rounded-md bg-secondary text-muted-foreground [&_svg]:size-4">
      {Own ? <Own /> : <Mark slug={name} />}
    </span>
  );
}

/** A hidden install in the top bar: its count and a small bar; a click shows the window again. */
export function InstallPill({ install, onShow }: { install: Install; onShow: () => void }) {
  const words = wordsOf(install, install.packages);
  const { total, ended, ok, done } = tally(install);
  return (
    <Button variant="ghost" size="xs" onClick={onShow} className="shrink-0 gap-2 rounded-full bg-wash px-2">
      <Icons.Services />
      <span className="tabular-nums">{done ? `${words.Ed} ${ok} of ${total}` : `${words.ing} ${ended} of ${total}`}</span>
      <span className="h-1 w-12 overflow-hidden rounded-full bg-wash">
        <span className={cn("block h-full rounded-full", done ? "bg-success" : "bg-foreground")} style={{ width: `${total ? (ended / total) * 100 : 0}%` }} />
      </span>
    </Button>
  );
}
