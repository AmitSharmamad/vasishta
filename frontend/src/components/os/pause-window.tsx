"use client";

// What the chat waits on you for, as a desktop dialog in plain words
// (lib/pauses.ts): the calls held for your say that reach past the chat, one at
// a time or several answered together. The answer goes back the chat's own way, so
// the chat's card settles with it; the card only points here. Hide tucks the
// dialog away; Waiting on you in the top bar brings it back.
import { useEffect, useState } from "react";
import type { TimerRow } from "@/lib/agent";
import { hashOf, hashOfId } from "@/lib/chat-stream";
import { cronToEnglish } from "@/lib/cron";
import { Icons } from "@/lib/icons";
import { Mark } from "@/lib/marks";
import type { PermissionDecision } from "@/lib/permission";
import { buttonsOf, type Pause } from "@/lib/pauses";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ToolGlyph } from "@/components/chat/tool-icons";
import { AskSentence, CallMark } from "@/components/chat/message";
import { Folded, WaitCard } from "@/components/chat/wait-card";
import { DialogWindow } from "./dialog-window";
import { usePackages } from "./packages";

type Args = Record<string, unknown>;
const text = (v: unknown) => (typeof v === "string" ? v : "");
const argsOf = (args: unknown): Args => (args !== null && typeof args === "object" ? (args as Args) : {});

/** One held call, said for the user: what it does and the service it touches; its buttons are buttonsOf's. */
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
};

/** When a timer fires, in words; a schedule with no plain reading is just a set schedule. */
function whenOf(cron: string): string {
  const said = cronToEnglish(cron);
  return said === cron ? "On a set schedule" : `${said[0]!.toUpperCase()}${said.slice(1)} (UTC)`;
}

/** What each fire or event does, in words. */
function eachOf(outcome: unknown): string {
  const o = argsOf(outcome);
  if (o.kind === "agent") return `It comes back to this chat, and Vasishta works from this: “${text(o.context)}”`;
  return o.kind === "notify" ? `You get a notification${text(o.message) ? `: “${text(o.message)}”` : ""}` : "Vasishta runs its own steps";
}

const them = (n: number) => (n === 1 ? "it" : "them");

function plainOf(tool: string, args: unknown, timers: TimerRow[], packages: Set<string>): Plain {
  const a = argsOf(args);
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
      };
    }
    case "update": {
      const names = (Array.isArray(a.specs) ? a.specs : []).map((s) => text(argsOf(s).name)).filter(Boolean);
      const what = names.length === 1 ? names[0]! : `${names.length} services`;
      return {
        head: `Update ${what}?`,
        sub: `Only ${names.length === 1 ? "its" : "their"} operations change. The sign-in and your saved credentials stay as they are.`,
        names,
        line: `Update ${names.join(", ")}`,
        service: names[0] ?? "",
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
      return { head: `Uninstall ${what}?`, sub, names, packages: gone, line: `Uninstall ${all.join(", ")}`, service: names[0] ?? "" };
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
      };
    }
    case "unschedule": {
      const timer = timers.find((t) => hashOfId(t.id) === hashOf(text(a.id)));
      const label = timer ? `“${timer.label}”` : "a timer";
      return {
        head: `Stop ${timer ? `the timer ${label}` : "a timer"}?`,
        sub: "It won't run again.",
        facts: timer ? [["When", whenOf(timer.config.cron)]] : undefined,
        line: `Stop ${label}`,
        service: "",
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
      };
    }
    case "web": {
      const service = text(a.service);
      return { head: `Switch web search to ${service}?`, sub: "Every web search goes through it from now on.", line: `Switch web search to ${service}`, service };
    }
    default:
      return { head: `Allow ${tool}?`, line: tool, service: text(a.service) };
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

/** A chat's question asked at the desktop's corner, wherever the user is, while the chat's own card is not in view:
 *  the same words and the same two buttons. Show goes to where it would land, or to the chat. */
export function PauseCorner({ pause, onShow, onHide }: { pause: Pause; onShow: (() => void) | null; onHide: () => void }) {
  const { calls } = pause.entry;
  const only = calls.length === 1 ? calls[0]! : null;
  const buttons = only ? buttonsOf(only) : { no: "Don't do any", yes: `Do all ${calls.length}`, deletes: false };
  const reason = only ? text(argsOf(only.args).reason) : "";
  const all = (decision: PermissionDecision) => pause.decide(calls.map(() => decision));
  return (
    <div role="region" aria-label="Vasishta is waiting for you" className="rise absolute top-16 right-4 z-30 w-[min(26rem,calc(100%-2rem))] rounded-lg shadow-raised ring-2 ring-accent">
      <WaitCard
        live={false}
        glyph={only ? <CallMark tool={only.tool} args={only.args} /> : <Icons.AskPermission className="size-3.5" aria-hidden />}
        who="Vasishta"
        sentence={only ? <AskSentence tool={only.tool} args={only.args} /> : `wants to run ${calls.length} tool calls`}
        aside={
          <Button variant="ghost" size="icon-xs" aria-label="Hide" onClick={onHide}>
            <Icons.Minimise />
          </Button>
        }
        actions={
          <>
            {onShow ? (
              <Button size="sm" variant="outline" onClick={onShow} className="mr-auto">
                Show
              </Button>
            ) : null}
            <Button size="sm" variant="ghost" onClick={() => all("reject")}>
              {buttons.no}
            </Button>
            <Button size="sm" variant={buttons.deletes ? "destructive" : "default"} onClick={() => all("approve")}>
              {buttons.yes}
            </Button>
          </>
        }
      >
        {reason ? <Folded text={reason} className="text-ui" /> : null}
      </WaitCard>
    </div>
  );
}

export function PauseWindow({ pause, onHide }: { pause: Pause; onHide: () => void }) {
  const calls = pause.entry.calls;
  const timers = useTimers(calls.some((c) => c.tool === "unschedule"));
  // Which names are packages, for an uninstall: the packages installed as the dialog opened.
  const installed = usePackages();
  const packages = new Set(installed.map((row) => row.name));
  const plains = calls.map((c) => plainOf(c.tool, c.args, timers, packages));
  // The agent takes one word for every call held together, so the buttons answer them all.
  const all = (decision: PermissionDecision) => pause.decide(calls.map(() => decision));

  if (calls.length === 1) {
    const plain = plains[0]!;
    const call = calls[0]!;
    const reason = text(argsOf(call.args).reason);
    const buttons = buttonsOf(call);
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
              {buttons.no}
            </Button>
            <Button variant={buttons.deletes ? "destructive" : "default"} onClick={() => all("approve")}>
              {buttons.yes}
            </Button>
          </>
        }
      >
        {reason ? (
          <div className="grid shrink-0 rounded-md bg-wash px-3 py-2 text-ui">
            <span className="text-xs text-faint">Vasishta&apos;s reason</span>
            <Folded text={reason} />
          </div>
        ) : null}
        {plain.names?.length ? (
          <ul className="flex max-h-56 shrink-0 flex-col gap-2 overflow-y-auto">
            {plain.names.map((name) => (
              <li key={name} className="flex items-center gap-3 rounded-md bg-wash px-3 py-2 text-ui">
                <span className="grid size-8 shrink-0 place-items-center rounded-md bg-secondary">
                  <Mark slug={name} />
                </span>
                <span className="min-w-0 truncate font-medium">{name}</span>
              </li>
            ))}
          </ul>
        ) : null}
        {plain.packages?.length ? (
          <ul className="flex max-h-56 shrink-0 flex-col gap-2 overflow-y-auto">
            {plain.packages.map((file) => (
              <li key={file} className="flex items-center gap-3 rounded-md bg-wash px-3 py-2 text-ui">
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

  return (
    <DialogWindow
      title="Vasishta is waiting on you"
      mark={<ToolGlyph name="calls" />}
      head={`Do these ${calls.length} things?`}
      sub="They go ahead together, or none of them does."
      onHide={onHide}
      foot={
        <>
          <Button variant="ghost" onClick={() => all("reject")}>
            Don&apos;t do any
          </Button>
          <Button onClick={() => all("approve")}>Do all {calls.length}</Button>
        </>
      }
    >
      <ul className="flex max-h-56 shrink-0 flex-col gap-2 overflow-y-auto">
        {calls.map((call, i) => (
          <li key={i} className="flex items-center gap-3 rounded-md bg-wash px-3 py-2 text-ui">
            <span className="grid size-8 shrink-0 place-items-center rounded-md bg-secondary [&_svg]:size-4">
              <MarkOf plain={plains[i]!} tool={call.tool} />
            </span>
            <span className="line-clamp-2 min-w-0 flex-1" title={plains[i]!.line}>
              {plains[i]!.line}
            </span>
          </li>
        ))}
      </ul>
    </DialogWindow>
  );
}
