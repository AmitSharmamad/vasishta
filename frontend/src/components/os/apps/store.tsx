"use client";

// The Store, as a desktop window draws it: the packages it offers (lib/store.ts:
// today the ones that come with Vasishta, built by `make store`), inside the
// window frame (frame.tsx), which holds the places (all, installed, updates),
// the filter and the view (rows, or tiles), all in the window's address. Each
// package says what it brings and how it stands: installed, an update waiting,
// or the one step it offers. A row opens it on the right (`?open=`), as
// Services opens a service: what it installs, its version and source, and at
// the foot Uninstall and the main action. Install keeps the package in the
// sandbox, then runs the install tool with the click as its approval, as the
// Installer does; an installed one is told by the packages installed (packages.ts).
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { keepPackage } from "@/app/os/actions";
import type { AppRow } from "@/lib/agent";
import { sizeOf } from "@/lib/files";
import { Icons } from "@/lib/icons";
import type { Listed } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Working } from "@/components/motion";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/app/empty-state";
import { RecordList, RecordRow } from "@/components/app/record-list";
import { State } from "@/components/app/state";
import { useOpenHref } from "../open";
import { Pane } from "../pane";
import { packagesChanged, usePackages } from "../packages";
import { SIGNS_IN, called, run, typesOf } from "./installer";

type Show = "all" | "installed" | "updates";
const SHOWS: Show[] = ["all", "installed", "updates"];

/** How a package stands against the packages installed. */
type Standing = "none" | "installed" | "update" | "busy";

/** Each standing in the one way a state shows (app/state.tsx): its word, and the state that gives its tone. */
const STANDING: Record<Standing, { label: string; state: string }> = {
  none: { label: "Not installed", state: "off" },
  installed: { label: "Installed", state: "ok" },
  update: { label: "Update available", state: "stale" },
  busy: { label: "Installing", state: "working" },
};

/** What a package brings, in a few words. */
const brings = (pkg: Listed) => [pkg.service ? "A service" : "", pkg.app ? (pkg.service ? "an app" : "An app") : ""].filter(Boolean).join(" and ");

export function StoreApp({ catalog }: { catalog: Listed[] }) {
  const search = useSearchParams();
  const go = useOpenHref();
  const show: Show = SHOWS.includes(search?.get("show") as Show) ? (search?.get("show") as Show) : "all";
  const open = search?.get("open") ?? "";
  const grid = search?.get("view") === "grid";
  const q = (search?.get("q") ?? "").toLowerCase();
  const installed = new Map(usePackages().map((row) => [row.name, row]));
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ name: string; message: string } | null>(null);

  /** This list's address, with a package open or not. */
  const to = (opened: string) => {
    const next = new URLSearchParams(search?.toString());
    if (opened) next.set("open", opened);
    else next.delete("open");
    const query = next.toString();
    return query ? `/store?${query}` : "/store";
  };
  const standing = (pkg: Listed): Standing => {
    if (busy === pkg.name) return "busy";
    const row = installed.get(pkg.name);
    if (!row) return "none";
    return row.version && row.version !== pkg.version ? "update" : "installed";
  };
  const install = async (pkg: Listed) => {
    if (busy) return;
    setBusy(pkg.name);
    setProblem(null);
    const keptIt = await keepPackage(pkg.name);
    const done = "path" in keptIt ? await run(keptIt.path, false).catch(() => null) : null;
    setBusy(null);
    if (!done?.installed) {
      const message = "message" in keptIt ? keptIt.message : (done?.message ?? done?.refusal ?? "cannot reach the agent — is it running?");
      return setProblem({ name: pkg.name, message });
    }
    packagesChanged();
  };
  const uninstall = async (pkg: Listed) => {
    if (busy) return;
    setBusy(pkg.name);
    setProblem(null);
    const res = await called("uninstall", { reason: "Uninstall a package from the Store", names: [pkg.name] }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as { removed?: boolean; message?: string | null; refusal?: string | null }[] | null;
    setBusy(null);
    const first = Array.isArray(body) ? body[0] : null;
    if (!first?.removed) return setProblem({ name: pkg.name, message: first?.message ?? first?.refusal ?? "cannot reach the agent — is it running?" });
    packagesChanged();
  };

  const listed = catalog
    .filter((pkg) => show === "all" || (show === "installed" ? standing(pkg) !== "none" : standing(pkg) === "update"))
    .filter((pkg) => !q || pkg.name.toLowerCase().includes(q) || pkg.description.toLowerCase().includes(q));
  const chosen = catalog.find((pkg) => pkg.name === open) ?? null;

  /** The one step a package offers, or none when it is installed. */
  const step = (pkg: Listed, big = false) => {
    const s = standing(pkg);
    if (s === "installed") return null;
    return (
      <Button size={big ? "default" : "sm"} variant={big ? "default" : "outline"} disabled={s === "busy" || (!!busy && busy !== pkg.name)} onClick={() => void install(pkg)}>
        {s === "busy" ? <Working className="size-3.5" /> : null}
        {s === "busy" ? "Installing…" : s === "update" ? "Update" : "Install"}
      </Button>
    );
  };

  const panel = chosen ? (
    <Pane
      key={chosen.name}
      label="Package"
      close={to("")}
      title={
        <>
          <span className="grid size-9 place-items-center rounded-lg bg-secondary text-muted-foreground [&_svg]:size-4.5">
            <Icons.Add />
          </span>
          {chosen.name}
        </>
      }
      meta={
        <>
          <State state={STANDING[standing(chosen)].state} label={STANDING[standing(chosen)].label} />
          <span className="font-mono text-xs">{chosen.version}</span>
          <span>{sizeOf(chosen.bytes)}</span>
          <span>Comes with Vasishta</span>
        </>
      }
      body={<PackageBody pkg={chosen} row={installed.get(chosen.name)} standing={standing(chosen)} problem={problem?.name === chosen.name ? problem.message : null} go={go} />}
      footer={
        <>
          {standing(chosen) === "installed" || standing(chosen) === "update" ? (
            <Button variant="ghost" size="sm" disabled={!!busy} onClick={() => void uninstall(chosen)} className="text-muted-foreground">
              <Icons.Delete />
              Uninstall
            </Button>
          ) : null}
          <span className="flex-1" />
          {standing(chosen) === "installed" && chosen.app ? <Button onClick={() => go(`/apps/${encodeURIComponent(chosen.name)}`)}>Open {chosen.name}</Button> : step(chosen, true)}
        </>
      }
    />
  ) : null;

  return (
    <div className="flex h-full min-h-0">
      <div className={cn("flex flex-col gap-3 overflow-y-auto", chosen ? "w-80 shrink-0 p-3" : "min-w-0 flex-1 p-4")}>
        {!catalog.length ? (
          <EmptyState title="The Store is empty" description="Run make store to build the packages that come with Vasishta." />
        ) : !listed.length ? (
          <EmptyState
            title={show === "updates" ? "Everything is up to date" : show === "installed" ? "Nothing installed yet" : "No package matches"}
            description={show === "updates" ? "A package with a newer version shows here." : show === "installed" ? "Install a package from All packages." : "Try fewer words."}
          />
        ) : grid && !chosen ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-2.5">
            {listed.map((pkg) => (
              <Link key={pkg.name} href={to(pkg.name)} scroll={false} className="flex flex-col items-center gap-2.5 rounded-lg bg-card p-4 text-center shadow-card hover:bg-secondary">
                <span className="grid size-12 place-items-center rounded-xl bg-secondary text-muted-foreground [&_svg]:size-6">
                  <Icons.Add />
                </span>
                <span className="w-full truncate text-ui font-medium">{pkg.name}</span>
                <span className="w-full truncate text-xs text-faint">{brings(pkg)}</span>
                <State state={STANDING[standing(pkg)].state} label={STANDING[standing(pkg)].label} className="text-xs" />
              </Link>
            ))}
          </div>
        ) : (
          <RecordList label="Packages">
            {listed.map((pkg) => (
              <RecordRow
                key={pkg.name}
                href={to(pkg.name)}
                scroll={false}
                selected={pkg.name === open}
                icon={<Icons.Add />}
                title={pkg.name}
                meta={`${brings(pkg)} · ${pkg.version}`}
                state={standing(pkg) === "installed" ? <State state="ok" label="Installed" /> : step(pkg)}
              />
            ))}
          </RecordList>
        )}
      </div>
      {panel}
    </div>
  );
}

/** A package on the right: its line, what each half installs, and where it comes from. */
function PackageBody({
  pkg,
  row,
  standing,
  problem,
  go,
}: {
  pkg: Listed;
  row: AppRow | undefined;
  standing: Standing;
  problem: string | null;
  go: (href: string) => void;
}) {
  const done = standing === "installed" || standing === "update";
  const signsIn = pkg.service ? SIGNS_IN[pkg.service.auth] : undefined;
  return (
    <div className="flex flex-col gap-5 text-ui">
      <p className="leading-6">{pkg.description}</p>
      {standing === "busy" ? (
        <p className="flex items-center gap-2 text-xs text-muted-foreground" aria-live="polite">
          <Working className="size-3.5" />
          {row ? "Updating" : "Installing"} {pkg.name}: checking every file, then writing its service and app
        </p>
      ) : null}
      {problem ? (
        <p role="alert" className="rounded-lg bg-danger/10 px-3.5 py-3 font-mono text-xs leading-5 break-words text-foreground">
          {problem}
        </p>
      ) : null}
      <section aria-labelledby="store-installs" className="flex flex-col gap-2">
        <h3 id="store-installs" className="label-sm">
          What it installs
        </h3>
        <ul className="overflow-hidden rounded-lg border border-border bg-background">
          {pkg.service ? (
            <li className="flex items-center gap-3 px-3.5 py-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-md bg-secondary text-muted-foreground [&_svg]:size-4">
                <Icons.Services />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-medium">A service the agent can call</span>
                <span className="mt-0.5 text-muted-foreground">
                  {[signsIn ? `Signs in with ${signsIn}` : "Needs no sign-in", `${pkg.service.documents} documents the agent can search`].join(" · ")}
                </span>
              </span>
              {done && signsIn ? (
                <Button variant="outline" size="sm" onClick={() => go(`/services?open=${encodeURIComponent(pkg.name)}`)}>
                  Connect
                </Button>
              ) : null}
            </li>
          ) : null}
          {pkg.app ? (
            <li className="flex items-center gap-3 border-t border-border-muted px-3.5 py-3 first:border-t-0">
              <span className="grid size-9 shrink-0 place-items-center rounded-md bg-secondary text-muted-foreground [&_svg]:size-4">
                <Icons.Window />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-medium">An app on the desktop</span>
                <span className="mt-0.5 text-muted-foreground">Opens {typesOf(pkg.app.opens)} · runs sandboxed, seeing only what you open in it</span>
              </span>
              {done ? (
                <Button variant="outline" size="sm" onClick={() => go(`/apps/${encodeURIComponent(pkg.name)}`)}>
                  Open
                </Button>
              ) : null}
            </li>
          ) : null}
        </ul>
      </section>
      <section aria-labelledby="store-about" className="flex flex-col gap-2">
        <h3 id="store-about" className="label-sm">
          About
        </h3>
        <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2">
          <dt className="text-muted-foreground">Version</dt>
          <dd>
            {pkg.version}
            {standing === "update" && row?.version ? ` (you have ${row.version})` : ""}
          </dd>
          <dt className="text-muted-foreground">Size</dt>
          <dd className="tabular-nums">{sizeOf(pkg.bytes)}</dd>
          <dt className="text-muted-foreground">File</dt>
          <dd className="font-mono text-xs break-all">{pkg.file}</dd>
          <dt className="text-muted-foreground">Checked</dt>
          <dd>Every file against its digest, before anything is written</dd>
        </dl>
      </section>
    </div>
  );
}
