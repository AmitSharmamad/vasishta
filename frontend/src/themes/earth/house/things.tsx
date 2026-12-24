"use client";

// What of the page stands in the house: the buttons over the apps on the shelf, over the memories on the
// wall and over the letter on the table, and the words beside each of Vasishta's lights. They lie on the
// house's own things (page.ts); what is seen there is drawn from them (fronts.ts).
import { useEffect, useRef, type ReactNode } from "react";
import { APPS, appFor, TILE_APPS } from "@/components/os/apps";
import { appKeyOf } from "@/components/os/window";
import { Button } from "@/components/ui/button";
import { serviceHref } from "@/lib/gate";
import { Mark } from "@/lib/marks";
import { cn } from "@/lib/utils";
import type { Errand } from "./errands";
import type { Front } from "./fronts";
import { FLAMES } from "./flames";
import type { House } from "./house";
import { BUTTON, panelOf, WORDS } from "./page";
import { APPS_MOST, FRAMES } from "./plan";

/** The desktop's own apps, as many as the upper rows of the shelf hold. */
const ON_SHELF = [...APPS, ...TILE_APPS].slice(0, APPS_MOST);
/** What a service's box is made of, and the ink on it. */
const SERVICE_GROUND = "#262d39";
const PAPER_INK = "#ffffff";
const DARK_INK = "#1b1f27";
/** The one app colour that takes a dark glyph. */
const PALE = "#f2b53f";

function Thing({ panel, name, app, onEnter, children }: { panel: string; name: string; app?: string; onEnter: () => void; children?: ReactNode }) {
  const at = panelOf(panel)!;
  return (
    <Button
      variant="ghost"
      tabIndex={-1}
      data-house-panel={panel}
      data-earth-choice
      data-app={app}
      aria-label={name}
      onClick={onEnter}
      style={{ width: BUTTON, height: (BUTTON * at.high) / at.wide }}
      className="absolute top-0 left-0 grid place-items-center rounded-2xl p-0 hover:bg-transparent dark:hover:bg-transparent"
    >
      {children}
    </Button>
  );
}

/** A memory by its first words. */
const NAMED = 60;
const firstWords = (memory: string) => (memory.length > NAMED ? `${memory.slice(0, NAMED).trimEnd()}…` : memory);

/** The name under a box. */
const Name = ({ children }: { children: string }) => (
  <span data-house-name aria-hidden className="absolute top-full left-1/2 mt-1 max-w-48 -translate-x-1/2 truncate rounded-md px-2 text-base font-semibold">
    {children}
  </span>
);

/** The glyph on a button, as a picture by itself; a brand without a mark is its letter. */
function frontFrom(at: HTMLElement, service: boolean): Front {
  const ground = service ? SERVICE_GROUND : getComputedStyle(at).getPropertyValue("--tile").trim() || SERVICE_GROUND;
  const ink = ground.toLowerCase() === PALE ? DARK_INK : PAPER_INK;
  const drawn = at.querySelector("svg")?.cloneNode(true) as SVGElement | undefined;
  if (!drawn) {
    const letter = at.querySelector("[data-house-glyph]")?.textContent?.trim().slice(0, 1) ?? "";
    return { ground, glyph: `<svg xmlns="http://www.w3.org/2000/svg" width="168" height="168" viewBox="0 0 24 24"><text x="12" y="18" text-anchor="middle" font-family="monospace" font-weight="600" font-size="18" fill="${ink}">${letter}</text></svg>` };
  }
  for (const [name, value] of Object.entries({ xmlns: "http://www.w3.org/2000/svg", width: "168", height: "168", "stroke-width": "1.75" })) drawn.setAttribute(name, value);
  return { ground, glyph: drawn.outerHTML.replaceAll("currentColor", ink) };
}

/** `finding` while cards that were looked for stand in front of it all. */
export type InHouse = { finding: boolean; house: House | null; services: string[]; memories: string[]; waiting: boolean; errands: Errand[] };
/** `onChat` with null goes to the desktop that waits for you. */
type Going = { onOpen: (href: string) => void; onChat: (id: string | null) => void };

export function HouseThings({ finding, house, services, memories, waiting, errands, onOpen, onChat }: InHouse & Going) {
  const all = useRef<HTMLDivElement>(null);
  const shown = memories.slice(0, FRAMES.length);
  useEffect(() => {
    if (!house || !all.current) return;
    const fronts: (Front | null)[] = Array.from({ length: 27 }, () => null);
    for (const at of all.current.querySelectorAll<HTMLElement>('[data-house-panel^="tile-"]')) {
      const n = Number(at.dataset.housePanel!.slice("tile-".length));
      fronts[n] = frontFrom(at, n >= APPS_MOST);
    }
    house.show({ fronts, memories: shown }, getComputedStyle(all.current).fontFamily);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the memories are compared by what they say
  }, [house, services, shown.join("\n")]);

  return (
    <div ref={all} data-house-things data-finding={finding ? "" : undefined} className="contents">
      {ON_SHELF.map(({ href }, n) => {
        const { label, Icon } = appFor(href);
        return (
          <Thing key={href} panel={`tile-${n}`} name={label} app={appKeyOf(href)} onEnter={() => onOpen(href)}>
            <span data-house-glyph aria-hidden className="opacity-0"><Icon /></span>
            <Name>{label}</Name>
          </Thing>
        );
      })}
      {services.map((name, n) => (
        <Thing key={name} panel={`tile-${APPS_MOST + n}`} name={name} onEnter={() => onOpen(serviceHref(name))}>
          <span data-house-glyph aria-hidden className="opacity-0"><Mark slug={name} /></span>
          <Name>{name}</Name>
        </Thing>
      ))}
      {shown.map((memory, n) => (
        <Thing key={memory} panel={`frame-${n}`} name={`Memory: ${firstWords(memory)}`} onEnter={() => onOpen("/memories")} />
      ))}
      {waiting ? <Thing panel="letter" name="Waiting for you" onEnter={() => onChat(null)} /> : null}
      {Array.from({ length: FLAMES }, (_, n) => (
        <Words key={n} n={n} errand={errands[n]} onChat={onChat} />
      ))}
    </div>
  );
}

/** The words beside a light: why, and the call itself. A press goes to its chat. */
function Words({ n, errand, onChat }: { n: number; errand: Errand | undefined } & Pick<Going, "onChat">) {
  return (
    <Button
      variant="ghost"
      tabIndex={-1}
      data-house-words={n}
      data-state={errand?.state}
      data-under={errand?.station === "desk" ? "" : undefined}
      data-earth-choice={errand ? "" : undefined}
      aria-hidden={!errand}
      onClick={() => errand && onChat(errand.chat)}
      style={{ width: WORDS.width, height: WORDS.height }}
      className={cn("absolute top-0 left-0 flex flex-col items-center justify-end p-0 data-under:justify-start hover:bg-transparent dark:hover:bg-transparent", !errand && "pointer-events-none opacity-0")}
    >
      <span data-house-said className="grid max-w-full rounded-lg px-3 py-2 text-center text-ui text-(--bar-ink)">
        <span className="truncate">{errand?.state === "waits" ? "Waiting for you" : errand?.reason}</span>
        <span data-house-call className="truncate font-normal">{errand?.call}</span>
      </span>
    </Button>
  );
}
