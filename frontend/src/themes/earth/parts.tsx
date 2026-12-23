"use client";

// What the scene stands up beside the desktop's own windows: the plate and the cover of each
// workspace, the services round the agent, the cards of chats, and the names under them.
import type { ReactNode } from "react";
import { appFor } from "@/components/os/apps";
import { appKeyOf } from "@/components/os/window";
import { CallGlyph, ToolGlyph } from "@/components/chat/tool-icons";
import { Button } from "@/components/ui/button";
import { Mark } from "@/lib/marks";
import { cn } from "@/lib/utils";
import type { Doing } from "../scene";
import type { Call } from "./calls";
import { AGENT_NAME, cardKey, deskKey, nameKey, stationKey, usedKey } from "./places";

export const SAID: Record<Exclude<Doing, null>, string> = { working: "Working", waiting: "Waiting for you" };
const TONES: Record<Exclude<Doing, null>, string> = { working: "text-(--agent)", waiting: "text-accent" };

/** A name that stands by itself, and under it in fewer words what there is to know. */
export function Name({ of, name, note, doing = null, start = false }: { of: string; name: string; note?: string; doing?: Doing; start?: boolean }) {
  return (
    <p data-earth-part={nameKey(of)} aria-hidden className={cn("pointer-events-none absolute top-0 left-0 grid w-64 text-center text-base font-semibold text-(--bar-ink)", start && "text-left")}>
      <span className="truncate">{name}</span>
      <span className={cn("truncate text-ui font-normal", doing ? TONES[doing] : "text-(--earth-quiet)")}>{doing ? SAID[doing] : note}</span>
    </p>
  );
}

/** The agent's name under its light, and what it is doing. */
export function AgentName({ doing }: { doing: string }) {
  return (
    <p data-earth-part={AGENT_NAME} aria-hidden className="pointer-events-none absolute top-0 left-0 grid w-96 text-center text-base font-semibold text-(--bar-ink)">
      Vasishta
      <span className="truncate text-ui font-normal text-(--earth-quiet)">{doing}</span>
    </p>
  );
}

/** The plate and the cover lie on the page this many times smaller than they are drawn (flight.ts): they
 *  hold no words, and at a large screen's full size they would only cost. The classes say the same. */
const GROWN = 4;
const SMALL = "absolute top-0 left-0 h-1/4 w-1/4";

/** A workspace seen from outside: a plate under its windows, and over them the one button that goes in. */
export function DeskPlate({ n }: { n: number }) {
  return <span data-earth-part={deskKey(n)} data-earth-plate data-earth-grown={GROWN} aria-hidden className={SMALL} />;
}

export function DeskCover({ n, name, doing, onEnter }: { n: number; name: string; doing: Doing; onEnter: () => void }) {
  return (
    <Button
      variant="ghost"
      tabIndex={-1}
      data-earth-part={deskKey(n)}
      data-earth-choice
      data-earth-cover
      data-earth-grown={GROWN}
      data-doing={doing ?? undefined}
      aria-label={`${name}${doing ? `, ${SAID[doing]}` : ""}`}
      onClick={onEnter}
      className={cn(SMALL, "rounded-none hover:bg-transparent dark:hover:bg-transparent")}
    />
  );
}

/** A service the agent works with, or one of its own places. */
export function Station({ name, call, note, waiting, onEnter }: { name: string; call: Call | null; note: string; waiting: boolean; onEnter: () => void }) {
  const refused = call?.refused ?? false;
  return (
    <Button variant="ghost" tabIndex={-1} data-earth-part={stationKey(name)} data-earth-choice onClick={onEnter} className="group/station absolute top-0 left-0 h-28 w-40 flex-col gap-1 rounded-lg p-0 hover:bg-transparent dark:hover:bg-transparent">
      <span data-earth-tile className="grid size-12 place-items-center rounded-xl [&_svg]:size-6!">
        {call && !call.args.service ? <ToolGlyph name={call.tool} /> : <Mark slug={name} />}
      </span>
      <span className="max-w-full truncate text-base font-semibold text-(--bar-ink)">{name}</span>
      <span className={cn("max-w-full truncate text-ui font-normal", refused ? "text-danger" : waiting ? "text-accent" : "text-(--earth-quiet)")}>{refused ? "Refused" : waiting ? SAID.waiting : note}</span>
    </Button>
  );
}

/** What travels along a thread: the call, by its own icon. */
export function Parcel({ of, call }: { of: string; call: Call }) {
  return (
    <span data-earth-parcel={of} aria-hidden className="pointer-events-none absolute top-1/2 left-1/2 -mt-3 -ml-3 grid size-6 place-items-center rounded-md opacity-0">
      <CallGlyph name={call.tool} args={call.args} className="size-3.5" />
    </span>
  );
}

/** A chat, or a window that was looked for: its app, its name, and a word on when or where. */
export function Card({ id, app, name, note, services = [], doing = null, onEnter }: { id: string; app: string; name: string; note: string; services?: string[]; doing?: Doing; onEnter: () => void }) {
  const { Icon } = appFor(app);
  return (
    <Button
      variant="ghost"
      tabIndex={-1}
      data-earth-part={cardKey(id)}
      data-earth-choice
      data-earth-card
      data-doing={doing ?? undefined}
      onClick={onEnter}
      className="absolute top-0 left-0 h-28 w-70 flex-col items-stretch justify-between rounded-lg border border-border bg-background p-4 text-left whitespace-normal hover:bg-background dark:hover:bg-background"
    >
      <span className="line-clamp-2 text-base font-semibold text-foreground">{name}</span>
      <span className="flex items-center gap-2 text-ui font-normal text-muted-foreground">
        <span data-app-icon data-app={appKeyOf(app)} aria-hidden className="grid size-5 shrink-0 place-items-center [&_svg]:size-3!">
          <Icon />
        </span>
        <span className="truncate">{doing ? SAID[doing] : note}</span>
        <span className="ml-auto flex shrink-0 gap-2">
          {services.slice(0, 3).map((service) => (
            <Mark key={service} slug={service} className="size-4" />
          ))}
        </span>
      </span>
    </Button>
  );
}

/** What a chat called at the service gone into. */
export function Used({ chat, keys }: { chat: string; keys: string[] }) {
  const more = keys.length - USED_SHOWN;
  return (
    <ul data-earth-part={usedKey(chat)} data-earth-card className="absolute top-0 left-0 grid h-28 w-70 content-center gap-1 rounded-lg border border-border bg-background px-4 font-mono text-ui text-foreground">
      {keys.slice(0, USED_SHOWN).map((key) => (
        <li key={key} className="truncate">
          {key}
        </li>
      ))}
      {more > 0 ? <li className="text-muted-foreground">and {more} more</li> : null}
    </ul>
  );
}
const USED_SHOWN = 3;

/** Shown where a view has nothing to stand up yet. */
export function Nothing({ children }: { children: ReactNode }) {
  return <p className="pointer-events-none absolute top-1/3 left-1/2 w-96 max-w-full -translate-x-1/2 text-center text-base text-(--bar-ink)">{children}</p>;
}
