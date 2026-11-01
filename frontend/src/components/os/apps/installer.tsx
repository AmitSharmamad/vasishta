"use client";

// The installer: a .agent file opened on the desktop lands here. The file is
// checked first, a dry run of the install tool that writes nothing, and what
// it holds is shown as one row per half: a service the agent calls (how it
// signs in, how many documents it brings), an app on the desktop (sandboxed,
// and once in, the types it opens). Install runs the same tool for real: the
// click is the approval the tool asks for, so the call it holds is approved at
// once. Once in, Connect opens the service's panel and Open opens the app.
// Opened with `remove` (an app grid tile's Uninstall), it is the same window the
// other way round: what goes with the package, and Uninstall as the one approval.
import { useEffect, useState } from "react";
import type { AppRow } from "@/lib/agent";
import { Icons } from "@/lib/icons";
import { cn } from "@/lib/utils";
import { Working } from "@/components/motion";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/app/empty-state";
import { useOpenHref } from "../open";
import { packagesChanged, usePackages } from "../packages";

export type Installed = { name: string; auth: string; documents: number; written: boolean; version: string | null; app: boolean };
export type Outcome = { name: string; installed: Installed | null; refusal: string | null; message: string | null };
type State =
  | { at: "checking" }
  | { at: "refused"; message: string }
  | { at: "ready" | "installing" | "installed"; facts: Installed };

const JSON_BODY = { "content-type": "application/json" };

/** How a service signs in, in words, by its auth type (world/security/api); `public` needs none. */
export const SIGNS_IN: Record<string, string> = {
  key: "an API key",
  oauth: "OAuth",
  basic: "a username and password",
  connection: "a connection string",
  saml: "SAML",
  signed: "signed requests",
};

/** The first outcome of the batch of one; a refusal or a fault as an outcome with its message. */
async function outcome(res: Response): Promise<Outcome> {
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown> & Outcome[];
  if (!res.ok) {
    const message = typeof body.message === "string" ? body.message : typeof body.detail === "string" ? body.detail : `the agent replied HTTP ${res.status}`;
    return { name: "", installed: null, refusal: typeof body.refusal === "string" ? body.refusal : "error", message };
  }
  return Array.isArray(body) && body[0] ? body[0] : { name: "", installed: null, refusal: "empty", message: "nothing came back" };
}

/** A world tool as the user calls it: held for approval (202) when it asks, and this click is that approval. */
export async function called(tool: "install" | "uninstall", args: Record<string, unknown>): Promise<Response> {
  const res = await fetch(`/api/agent/tools/${tool}`, { method: "POST", headers: JSON_BODY, body: JSON.stringify(args) });
  if (res.status !== 202) return res;
  const { pending } = (await res.json()) as { pending: string };
  return fetch(`/api/agent/tools/pending/${pending}`, { method: "POST", headers: JSON_BODY, body: JSON.stringify({ approve: true }) });
}

/** The install tool on one package: a dry run answers at once; a real install is approved by the click. */
export async function run(path: string, dryRun: boolean): Promise<Outcome> {
  const reason = dryRun ? "Check a package before installing it" : "Install a package from the desktop";
  return outcome(await called("install", { reason, packages: [path], dry_run: dryRun }));
}

/** The installed package's app as the apps listing holds it: its line and the types it opens. */
async function appRow(name: string): Promise<AppRow | null> {
  const res = await fetch("/api/agent/apps").catch(() => null);
  if (!res?.ok) return null;
  const rows = (await res.json()) as AppRow[];
  return rows.find((row) => row.origin === "package" && row.name === name) ?? null;
}

/** `csv, json` → ".csv and .json"; a MIME type stays as it is. */
export function typesOf(opens: string[]): string {
  const shown = opens.map((t) => (t.includes("/") ? t : `.${t}`));
  return shown.length > 1 ? `${shown.slice(0, -1).join(", ")} and ${shown.at(-1)}` : (shown[0] ?? "");
}

const refused = (o: Outcome): State => ({ at: "refused", message: o.message ?? o.refusal ?? "refused" });

/** One half of a package as its row shows it. */
type Half = { key: string; Icon: typeof Icons.Services; title: string; line: string; note: string; action: { label: string; onClick: () => void } | null };

export function InstallerApp({ file, remove = null }: { file: { path: string; name: string } | null; remove?: string | null }) {
  return remove ? <Uninstaller name={remove} /> : <Installer file={file} />;
}

function Installer({ file }: { file: { path: string; name: string } | null }) {
  const go = useOpenHref();
  const [state, setState] = useState<State>({ at: "checking" });
  const [row, setRow] = useState<AppRow | null>(null);
  // Keyed on the file by its window (desktop-app.tsx), so another file is a fresh check.
  useEffect(() => {
    if (!file) return;
    let alive = true;
    run(file.path, true)
      .then((o) => alive && setState(o.installed ? { at: "ready", facts: o.installed } : refused(o)))
      .catch(() => alive && setState({ at: "refused", message: "cannot reach the agent — is it running?" }));
    return () => {
      alive = false;
    };
  }, [file]);
  if (!file) {
    return <EmptyState icon={Icons.Add} title="Nothing to install" description="Open a .agent file from the Sandbox or a chat, and it lands here." />;
  }
  const install = async () => {
    if (state.at !== "ready") return;
    setState({ at: "installing", facts: state.facts });
    const o = await run(file.path, false).catch(() => null);
    if (!o) return setState({ at: "refused", message: "cannot reach the agent — is it running?" });
    setState(o.installed ? { at: "installed", facts: o.installed } : refused(o));
    if (!o.installed) return;
    // The desktop's app grid lists the packages installed; tell it one changed.
    packagesChanged();
    if (o.installed.app) setRow(await appRow(o.installed.name));
  };
  const facts = "facts" in state ? state.facts : null;
  const done = state.at === "installed";
  const signsIn = facts ? SIGNS_IN[facts.auth] : undefined;
  const service = !!facts && (facts.documents > 0 || !!signsIn);
  const halves: Half[] = [];
  if (facts && service) {
    halves.push({
      key: "service",
      Icon: Icons.Services,
      title: "A service the agent can call",
      line: [signsIn ? `Signs in with ${signsIn}` : "Needs no sign-in", `${facts.documents} documents the agent can search`].join(" · "),
      note: !signsIn ? "" : done ? "Connect it so the agent can call it." : "You connect it after it is in.",
      action: done && signsIn ? { label: "Connect", onClick: () => go(`/services?open=${encodeURIComponent(facts.name)}`) } : null,
    });
  }
  if (facts?.app) {
    halves.push({
      key: "app",
      Icon: Icons.Window,
      title: "An app on the desktop",
      line: row?.opens.length ? `Opens ${typesOf(row.opens)} files` : "Opens in a window of its own",
      note: "Runs sandboxed: it sees only the file you open in it, nothing else on this desktop.",
      action: done ? { label: "Open", onClick: () => go(`/apps/${encodeURIComponent(facts.name)}`) } : null,
    });
  }
  const where = facts?.app && service ? "Its app is in Apps; the service is in Services." : facts?.app ? "It is in Apps." : "It is in Services.";

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-6">
        <div className="flex items-start gap-3.5">
          <span
            className={cn(
              "grid size-12 shrink-0 place-items-center rounded-xl [&_svg]:size-6",
              done ? "bg-success/15 text-success" : state.at === "refused" ? "bg-danger/15 text-danger" : "bg-secondary text-muted-foreground",
            )}
          >
            {done ? <Icons.StateOk /> : state.at === "refused" ? <Icons.Warning /> : <Icons.Add />}
          </span>
          <div className="flex min-w-0 flex-col gap-1">
            {facts ? (
              <div className="flex flex-wrap items-baseline gap-2">
                <h2 className="text-lg font-semibold text-balance">{facts.name}</h2>
                {facts.version ? <span className="rounded-md bg-secondary px-1.5 font-mono text-xs leading-5 text-muted-foreground">{facts.version}</span> : null}
              </div>
            ) : (
              <h2 className="text-lg font-semibold text-balance">{state.at === "checking" ? "Checking the package…" : "This package cannot be installed"}</h2>
            )}
            {row?.description ? <p className="text-ui text-muted-foreground">{row.description}</p> : null}
            <p className="truncate font-mono text-xs text-faint">{file.name}</p>
          </div>
        </div>

        {state.at === "refused" ? (
          <>
            <p role="alert" className="rounded-lg bg-danger/10 px-3.5 py-3 font-mono text-xs leading-5 break-words text-foreground">
              {state.message}
            </p>
            <p className="text-xs text-muted-foreground">Nothing was written. Ask the agent to fix the package, then open it again.</p>
          </>
        ) : null}

        {state.at === "checking" ? (
          <div aria-hidden className="flex flex-col gap-2">
            <span className="placeholder-breathe h-2.5 w-24 rounded-sm bg-wash" />
            <span className="placeholder-breathe h-16 rounded-lg bg-wash" />
            <span className="placeholder-breathe h-16 rounded-lg bg-wash" />
          </div>
        ) : null}

        {halves.length ? (
          <section aria-labelledby="installer-halves" className="flex flex-col gap-2">
            <h3 id="installer-halves" className="label-sm">
              What it installs
            </h3>
            <ul className="overflow-hidden rounded-lg border border-border bg-card">
              {halves.map((h) => (
                <li key={h.key} className="flex items-center gap-3 border-border px-3.5 py-3 not-first:border-t">
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-secondary text-muted-foreground [&_svg]:size-4.5">
                    <h.Icon />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-ui font-medium">{h.title}</span>
                    <span className="text-xs text-muted-foreground">{h.line}</span>
                    {h.note ? <span className="text-xs text-faint">{h.note}</span> : null}
                  </span>
                  {h.action ? (
                    <Button variant="outline" size="sm" onClick={h.action.onClick}>
                      {h.action.label}
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
            {state.at === "ready" ? (
              <p className="flex items-center gap-1.5 text-xs text-faint">
                <Icons.Check className="size-3.5" aria-hidden />
                Checked. Its files are whole and nothing is written until you install.
              </p>
            ) : done ? (
              <p className="text-xs text-muted-foreground">Installed just now. {where}</p>
            ) : null}
          </section>
        ) : null}
      </div>

      <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-border-muted bg-card px-4 py-3">
        {state.at === "installing" ? (
          <span className="mr-auto flex items-center gap-2 text-xs text-muted-foreground" aria-live="polite">
            <Working className="size-3.5" />
            Installing {facts?.name}…
          </span>
        ) : null}
        {state.at === "ready" || state.at === "installing" || state.at === "checking" ? (
          <Button onClick={install} disabled={state.at !== "ready"}>
            {state.at === "installing" ? "Installing…" : "Install"}
          </Button>
        ) : null}
        {done && facts?.app ? <Button onClick={() => go(`/apps/${encodeURIComponent(facts.name)}`)}>Open {facts.name}</Button> : null}
      </footer>
    </div>
  );
}

type Removal = { at: "ready" | "removing" | "removed" } | { at: "refused"; message: string };

/** An installed package the other way round: what goes with it, and Uninstall as the one approval. */
function Uninstaller({ name }: { name: string }) {
  // The package as it stands, else as it stood when the window opened: it is gone once it is uninstalled.
  const live = usePackages().find((row) => row.name === name) ?? null;
  const [opened] = useState(live);
  const row = live ?? opened;
  const [service, setService] = useState<boolean | null>(null);
  const [state, setState] = useState<Removal>({ at: "ready" });
  useEffect(() => {
    let alive = true;
    fetch(`/api/agent/services/${encodeURIComponent(name)}`)
      .then((res) => alive && setService(res.ok))
      .catch(() => alive && setService(false));
    return () => {
      alive = false;
    };
  }, [name]);
  const remove = async () => {
    if (state.at !== "ready") return;
    setState({ at: "removing" });
    const res = await called("uninstall", { reason: "Uninstall a package from the desktop", names: [name] }).catch(() => null);
    if (!res) return setState({ at: "refused", message: "cannot reach the agent — is it running?" });
    const body = (await res.json().catch(() => null)) as { removed?: boolean; message?: string | null; refusal?: string | null }[] | { detail?: string } | null;
    const first = Array.isArray(body) ? body[0] : null;
    if (first?.removed) {
      setState({ at: "removed" });
      packagesChanged();
      return;
    }
    const message = first?.message ?? first?.refusal ?? (body && !Array.isArray(body) ? body.detail : null) ?? `the agent replied HTTP ${res.status}`;
    setState({ at: "refused", message });
  };
  const known = !!row || service === true;
  const done = state.at === "removed";
  const halves = [
    row
      ? { key: "app", Icon: Icons.Window, title: "Its app", line: row.opens.length ? `Opens ${typesOf(row.opens)} files; it leaves Apps` : "It leaves Apps" }
      : null,
    service ? { key: "service", Icon: Icons.Services, title: "Its service", line: "With its documents, credential and webhooks" } : null,
  ].filter((h) => h !== null);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-6">
        <div className="flex items-start gap-3.5">
          <span
            className={cn(
              "grid size-12 shrink-0 place-items-center rounded-xl [&_svg]:size-6",
              done ? "bg-success/15 text-success" : state.at === "refused" ? "bg-danger/15 text-danger" : "bg-secondary text-muted-foreground",
            )}
          >
            {done ? <Icons.StateOk /> : state.at === "refused" ? <Icons.Warning /> : <Icons.Delete />}
          </span>
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex flex-wrap items-baseline gap-2">
              <h2 className="text-lg font-semibold text-balance">{done ? `${name} is uninstalled` : `Uninstall ${name}?`}</h2>
              {row?.version ? <span className="rounded-md bg-secondary px-1.5 font-mono text-xs leading-5 text-muted-foreground">{row.version}</span> : null}
            </div>
            {row?.description ? <p className="text-ui text-muted-foreground">{row.description}</p> : null}
          </div>
        </div>

        {state.at === "refused" ? (
          <p role="alert" className="rounded-lg bg-danger/10 px-3.5 py-3 font-mono text-xs leading-5 break-words text-foreground">
            {state.message}
          </p>
        ) : null}

        {!known && service === false && !done ? <p className="text-ui text-muted-foreground">No package named {name} is installed.</p> : null}

        {halves.length ? (
          <section aria-labelledby="uninstaller-halves" className="flex flex-col gap-2">
            <h3 id="uninstaller-halves" className="label-sm">
              {done ? "What went" : "What goes with it"}
            </h3>
            <ul className="overflow-hidden rounded-lg border border-border bg-card">
              {halves.map((h) => (
                <li key={h.key} className="flex items-center gap-3 border-border px-3.5 py-3 not-first:border-t">
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-secondary text-muted-foreground [&_svg]:size-4.5">
                    <h.Icon />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-ui font-medium">{h.title}</span>
                    <span className="text-xs text-muted-foreground">{h.line}</span>
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-xs text-faint">{done ? "Reinstall its .agent file to bring it back." : "Nothing is removed until you uninstall. Reinstall its .agent file to bring it back."}</p>
          </section>
        ) : null}
      </div>

      <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-border-muted bg-card px-4 py-3">
        {state.at === "removing" ? (
          <span className="mr-auto flex items-center gap-2 text-xs text-muted-foreground" aria-live="polite">
            <Working className="size-3.5" />
            Uninstalling {name}…
          </span>
        ) : null}
        {state.at === "ready" || state.at === "removing" ? (
          <Button variant="destructive" onClick={remove} disabled={state.at !== "ready" || !known}>
            {state.at === "removing" ? "Uninstalling…" : "Uninstall"}
          </Button>
        ) : null}
      </footer>
    </div>
  );
}
