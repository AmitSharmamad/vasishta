"use client";

// What the chat waits on you for, as a desktop dialog in plain words
// (lib/pauses.ts): the calls held for your say, one at a time or several with a
// say each, or the service a call waits to be signed in to. The answer goes
// back the chat's own way, so the chat's card settles with it. Hide tucks the
// dialog away; Waiting on you in the top bar brings it back.
import { useEffect, useState } from "react";
import type { TimerRow } from "@/lib/agent";
import { hashOf } from "@/lib/chat-stream";
import { cronToEnglish } from "@/lib/cron";
import { Icons } from "@/lib/icons";
import { Mark } from "@/lib/marks";
import type { PermissionDecision } from "@/lib/permission";
import type { Pause } from "@/lib/pauses";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { SignInCard } from "@/components/chat/signin-card";
import { ToolGlyph } from "@/components/chat/tool-icons";
import { DialogWindow } from "./dialog-window";
import { usePackages } from "./packages";

type Args = Record<string, unknown>;
const text = (v: unknown) => (typeof v === "string" ? v : "");
const argsOf = (args: unknown): Args => (args !== null && typeof args === "object" ? (args as Args) : {});

/** One held call, said for the user: what it does, the service it touches, and the two buttons. */
type Plain = {
  head: string;
  sub?: string;
  /** The services it installs or removes, one row each. */
  names?: string[];
  /** The packages it installs (their .agent file names) or removes (their names), one row each. */
  packages?: string[];
  facts?: [string, string][];
  /** Its one line among several. */
  line: string;
  service: string;
  no: string;
  yes: string;
};

/** When a timer fires, in words; a schedule with no plain reading is just a set schedule. */
function whenOf(cron: string): string {
  const said = cronToEnglish(cron);
  return said === cron ? "On a set schedule" : `${said[0]!.toUpperCase()}${said.slice(1)} (UTC)`;
}

/** What each fire or event does, in words. */
function eachOf(outcome: unknown): string {
  const o = argsOf(outcome);
  return o.kind === "notify" ? `You get a notification${text(o.message) ? `: “${text(o.message)}”` : ""}` : "Vasishta runs its own steps";
}

const them = (n: number) => (n === 1 ? "it" : "them");

function plainOf(tool: string, args: unknown, timers: TimerRow[], packages: Set<string>): Plain {
  const a = argsOf(args);
  const yesNo = { no: "Reject", yes: "Allow" };
  switch (tool) {
    case "install": {
      const names = (Array.isArray(a.specs) ? a.specs : []).map((s) => text(argsOf(s).name)).filter(Boolean);
      // A package is named by its /files path; its manifest's name is only known once it is opened.
      const packages = (Array.isArray(a.packages) ? a.packages : []).map((p) => text(p).slice(text(p).lastIndexOf("/") + 1)).filter(Boolean);
      const count = names.length + packages.length;
      const counted = [
        names.length ? `${names.length} ${names.length === 1 ? "service" : "services"}` : "",
        packages.length ? `${packages.length} ${packages.length === 1 ? "package" : "packages"}` : "",
      ].filter(Boolean);
      const what = count === 1 ? (names[0] ?? packages[0]!) : counted.join(" and ");
      const where = packages.length ? "in Apps and Services" : "in Services";
      return {
        head: `Install ${what}?`,
        sub: `Vasishta can use ${them(count)} once installed. You can remove ${them(count)} later ${where}.`,
        names,
        packages,
        line: `Install ${[...names, ...packages].join(", ")}`,
        service: names[0] ?? "",
        no: "Don't install",
        yes: "Install",
      };
    }
    case "uninstall": {
      const all = (Array.isArray(a.names) ? a.names : []).map(text).filter(Boolean);
      // A package is uninstalled by its name too; the packages installed tell it from a service.
      const gone = all.filter((name) => packages.has(name));
      const names = all.filter((name) => !packages.has(name));
      const counted = [
        names.length ? `${names.length} ${names.length === 1 ? "service" : "services"}` : "",
        gone.length ? `${gone.length} ${gone.length === 1 ? "package" : "packages"}` : "",
      ].filter(Boolean);
      const what = all.length === 1 ? all[0]! : counted.join(" and ");
      const sub = gone.length
        ? `Their apps leave Apps, and everything Vasishta kept for ${them(all.length)} goes too.`
        : `Everything Vasishta kept for ${them(all.length)} goes too.`;
      return { head: `Uninstall ${what}?`, sub, names, packages: gone, line: `Uninstall ${all.join(", ")}`, service: names[0] ?? "", ...yesNo };
    }
    case "schedule": {
      const label = text(a.label);
      const when = whenOf(text(a.cron));
      return {
        head: a.id ? `Change the timer “${label}”?` : `Set the timer “${label}”?`,
        sub: "It runs on its own, even when you're away.",
        facts: [["When", when], ["Each time", eachOf(a.outcome)]],
        line: `Set the timer “${label}” · ${when}`,
        service: "",
        ...yesNo,
      };
    }
    case "unschedule": {
      const timer = timers.find((t) => t.id === hashOf(text(a.id)));
      const label = timer ? `“${timer.label}”` : "a timer";
      return {
        head: `Stop ${timer ? `the timer ${label}` : "a timer"}?`,
        sub: "It won't run again.",
        facts: timer ? [["When", whenOf(timer.config.cron)]] : undefined,
        line: `Stop ${label}`,
        service: "",
        ...yesNo,
      };
    }
    case "webhook": {
      const service = text(a.service);
      const label = text(a.label);
      return {
        head: `Hear from ${service}: “${label}”?`,
        sub: `${service} will tell Vasishta each time it happens.`,
        facts: [["Each time", eachOf(a.outcome)]],
        line: `Hear from ${service}: “${label}”`,
        service,
        ...yesNo,
      };
    }
    case "web": {
      const service = text(a.service);
      return { head: `Switch web search to ${service}?`, sub: "Every web search goes through it from now on.", line: `Switch web search to ${service}`, service, ...yesNo };
    }
    default:
      return { head: `Allow ${tool}?`, line: tool, service: text(a.service), ...yesNo };
  }
}

/** The service's own mark, else the tool's glyph. */
function MarkOf({ plain, tool }: { plain: Plain; tool: string }) {
  return plain.service ? <Mark slug={plain.service} /> : <ToolGlyph name={tool} />;
}

/** The timers, read once when a held call names one by its id. */
function useTimers(wanted: boolean): TimerRow[] {
  const [timers, setTimers] = useState<TimerRow[]>([]);
  useEffect(() => {
    if (!wanted) return;
    let alive = true;
    fetch("/api/agent/timers?limit=100")
      .then((res) => (res.ok ? res.json() : []))
      .then((rows: TimerRow[]) => alive && setTimers(rows))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [wanted]);
  return timers;
}

export function PauseWindow({ pause, onHide }: { pause: Pause; onHide: () => void }) {
  return pause.kind === "signin" ? <SignInWindow pause={pause} onHide={onHide} /> : <CallsWindow pause={pause} onHide={onHide} />;
}

function CallsWindow({ pause, onHide }: { pause: Extract<Pause, { kind: "permission" }>; onHide: () => void }) {
  const calls = pause.entry.calls;
  const timers = useTimers(calls.some((c) => c.tool === "unschedule"));
  // Which names are packages, for an uninstall: the packages installed as the dialog opened.
  const installed = usePackages();
  const packages = new Set(installed.map((row) => row.name));
  const plains = calls.map((c) => plainOf(c.tool, c.args, timers, packages));
  const [picked, setPicked] = useState<(PermissionDecision | undefined)[]>(() => calls.map(() => undefined));
  const all = (decision: PermissionDecision) => pause.decide(calls.map(() => decision));

  if (calls.length === 1) {
    const plain = plains[0]!;
    const call = calls[0]!;
    const reason = text(argsOf(call.args).reason);
    return (
      <DialogWindow
        title="Vasishta is waiting on you"
        mark={<MarkOf plain={plain} tool={call.tool} />}
        head={plain.head}
        sub={plain.sub}
        onHide={onHide}
        foot={
          <>
            <Button variant="ghost" onClick={() => all("reject")}>
              {plain.no}
            </Button>
            <Button onClick={() => all("approve")}>{plain.yes}</Button>
          </>
        }
      >
        {reason ? (
          <p className="rounded-md bg-wash px-3 py-2.5 text-ui">
            <span className="block text-xs text-faint">Vasishta&apos;s reason</span>
            {reason}
          </p>
        ) : null}
        {plain.names?.length ? (
          <ul className="flex flex-col gap-1.5">
            {plain.names.map((name) => (
              <li key={name} className="flex items-center gap-3 rounded-md bg-wash px-3 py-2.5 text-ui">
                <span className="grid size-8 shrink-0 place-items-center rounded-md bg-secondary">
                  <Mark slug={name} />
                </span>
                <span className="min-w-0 truncate font-medium">{name}</span>
              </li>
            ))}
          </ul>
        ) : null}
        {plain.packages?.length ? (
          <ul className="flex flex-col gap-1.5">
            {plain.packages.map((file) => (
              <li key={file} className="flex items-center gap-3 rounded-md bg-wash px-3 py-2.5 text-ui">
                <span className="grid size-8 shrink-0 place-items-center rounded-md bg-secondary text-muted-foreground [&_svg]:size-4">
                  <Icons.Add />
                </span>
                <span className={cn("min-w-0 truncate", file.endsWith(".agent") ? "font-mono text-xs" : "font-medium")}>{file}</span>
              </li>
            ))}
          </ul>
        ) : null}
        {plain.facts?.length ? (
          <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-ui">
            {plain.facts.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted-foreground">{k}</dt>
                <dd className="min-w-0 break-words">{v}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </DialogWindow>
    );
  }

  const decided = picked.filter((d) => d !== undefined).length;
  return (
    <DialogWindow
      title="Vasishta is waiting on you"
      mark={<ToolGlyph name="calls" />}
      head={`Allow ${calls.length} things?`}
      sub="Decide each one, or all at once. They go ahead only if you allow every one."
      onHide={onHide}
      foot={
        <>
          <span className="mr-auto text-xs text-muted-foreground tabular-nums">
            {decided} of {calls.length} decided
          </span>
          <Button variant="ghost" onClick={() => all("reject")}>
            Reject all
          </Button>
          <Button variant="secondary" onClick={() => all("approve")}>
            Allow all
          </Button>
          <Button disabled={decided < calls.length} onClick={() => pause.decide(picked.map((d) => d ?? "reject"))}>
            Send
          </Button>
        </>
      }
    >
      <ul className="flex flex-col gap-1.5">
        {calls.map((call, i) => (
          <li key={i} className="flex items-center gap-3 rounded-md bg-wash px-3 py-2.5 text-ui">
            <span className="grid size-8 shrink-0 place-items-center rounded-md bg-secondary [&_svg]:size-4">
              <MarkOf plain={plains[i]!} tool={call.tool} />
            </span>
            <span className="min-w-0 flex-1 truncate">{plains[i]!.line}</span>
            <span className="flex shrink-0 gap-0.5 rounded-md bg-field p-0.5">
              {(["reject", "approve"] as const).map((d) => (
                <Button
                  key={d}
                  variant="ghost"
                  size="xs"
                  aria-pressed={picked[i] === d}
                  onClick={() => setPicked((all) => all.map((p, j) => (j === i ? d : p)))}
                  className={cn("h-6 px-2", picked[i] === d ? (d === "reject" ? "bg-secondary text-danger" : "bg-secondary text-foreground") : "text-muted-foreground")}
                >
                  {d === "reject" ? plains[i]!.no : plains[i]!.yes}
                </Button>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </DialogWindow>
  );
}

/** Why a sign-in is held, as the dialog's question. */
const SIGN_IN: Record<string, (service: string) => { head: string; sub: string }> = {
  auth_missing: (s) => ({ head: `Set up ${s}`, sub: `Vasishta doesn't know how to sign in to ${s} yet.` }),
  credential_missing: (s) => ({ head: `Connect ${s}`, sub: `Vasishta needs your ${s} credential to carry on.` }),
  credential_rejected: (s) => ({ head: `Connect ${s} again`, sub: `${s} didn't accept the credential it has.` }),
  sign_in_required: (s) => ({ head: `Sign in to ${s}`, sub: `Vasishta needs you signed in to ${s} to carry on.` }),
  credential_expired: (s) => ({ head: `Sign in to ${s} again`, sub: "Your sign-in has expired." }),
};

function SignInWindow({ pause, onHide }: { pause: Extract<Pause, { kind: "signin" }>; onHide: () => void }) {
  const service = pause.entry.service;
  const said = (SIGN_IN[pause.entry.refusal] ?? SIGN_IN.credential_missing!)(service);
  return (
    <SignInCard
      entry={pause.entry}
      isLast
      busy={false}
      onDecide={pause.decide}
      frame={({ actions, body }) => (
        <DialogWindow title="Sign in" mark={<Mark slug={service} />} head={said.head} sub={said.sub} onHide={onHide} foot={actions}>
          {body}
          <p className="text-xs text-muted-foreground">It stays on this computer, and Vasishta never sees it. The task carries on once you&apos;re in.</p>
        </DialogWindow>
      )}
    />
  );
}
