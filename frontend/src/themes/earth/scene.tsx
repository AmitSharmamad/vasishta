"use client";

// Earth's scene: you can step back from the desktop. One step out you stand up from it, in a house: the
// desktops hang on the study's wall, the apps are on the shelf, and the agent is a small light that goes
// where its calls are at work. The next is the universe: the services it works with stand over it, your
// workspaces lie before it, and each call passes between them. The last are your chats by day. The
// desktop itself is the near end of it, and is as it always was.
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { chatHref } from "@/components/os/links";
import type { SceneProps } from "../scene";
import { BarButtons } from "./bar";
import { Foot } from "./foot";
import { HouseThings } from "./house/things";
import { screensOf } from "./house/plan";
import { useErrands } from "./house/use-errands";
import { useHouse } from "./house/use-house";
import { useWalk } from "./house/use-walk";
import { useKeys, useLook, useWheel, type Way } from "./hands";
import { Chats, Desks, Titles, Work } from "./outside";
import { Nothing } from "./parts";
import type { Size } from "./places";
import { useFound } from "./use-found";
import { useSky } from "./use-sky";
import { useRunningNow } from "./use-running";
import { useKnown, useTold } from "./use-standing";
import { focusNext, useFocus, useView } from "./use-view";
import { DESKTOP, UNIVERSE, stepFrom, type View } from "./views";
import "./scene.css";

/** The desk's size until it is measured. */
const FIRST: Size = { width: 1440, height: 820 };
const IN_HOUSE = "In the house. The arrow keys walk, Tab goes from thing to thing, Enter goes in, Escape sits down at your desktop.";
const SAID = "Outside the desktop. Arrow keys go from thing to thing, Enter goes in, Escape comes back.";

export function EarthScene(props: SceneProps) {
  const { desk, bar, covered, arrivals, windows, spaces, space, onSpace, onWindow, onOpen } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const rooms = useRef<HTMLCanvasElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [view, setView] = useView(arrivals);
  const [size, setSize] = useState(FIRST);
  const out = view.at !== "desktop";
  const running = useRunningNow(props.running, out);
  const given = useMemo(() => ({ ...props, running }), [props, running]);
  const known = useKnown(view, given);
  const { typed, setTyped, offered, front, shown, clear, take } = useFound(windows, known.chats);
  const { flight, drawn } = useSky(desk, canvas, useTold(view, size, known, front, given), setSize);

  const { house, opening, open, wake } = useHouse(flight, rooms);
  const screens = useMemo(() => screensOf(spaces, space), [spaces, space]);
  /** The desktop that waits for you. */
  const waiting = spaces.find(({ doing }) => doing === "waiting")?.n;
  const errands = useErrands(known.calls, running, windows, screens, known.shelf, waiting !== undefined, view.at === "house");
  useEffect(() => house?.tell({ errands, waits: waiting !== undefined }), [house, errands, waiting]);
  const inHouse = view.at === "house";

  const go = async (to: View) => {
    clear();
    // The house is loaded when it is first stepped into; until then you stay where you are.
    if (to.at === "house" && !house && !(await open())) return;
    setView(to);
  };
  /** Home to the desktop, and there to what was gone into. */
  const enter = (there: () => void) => {
    go(DESKTOP);
    there();
  };
  const step = (way: Way) => go(stepFrom(view, way));
  useFocus(scene, out);
  useLook(desk, flight, out && !inHouse);
  useWalk(desk, house, inHouse, wake);
  useWheel(desk, out, (way, at) => {
    const choice = way === "in" ? at.closest<HTMLElement>("[data-earth-choice]") : null;
    if (choice) choice.click();
    else step(way);
  });
  useKeys(out, {
    onStep: step,
    onNext: (by) => focusNext(desk.current, by),
    onBack: () => (front ? clear() : go(view.at === "service" ? UNIVERSE : DESKTOP)),
    onType: () => field.current?.focus({ preventScroll: true }),
    walks: inHouse,
  });

  const buttons = (
    <BarButtons
      view={view}
      opening={opening}
      offered={offered?.length ?? 0}
      onView={go}
      onTake={() => {
        go(UNIVERSE);
        take();
      }}
    />
  );
  return (
    <>
      <canvas ref={canvas} data-earth-sky data-drawn={drawn ? "" : undefined} data-covered={covered ? "" : undefined} aria-hidden className="pointer-events-none absolute inset-0 size-full" />
      <canvas ref={rooms} data-earth-house aria-hidden className="pointer-events-none absolute inset-0 size-full" />
      <div ref={scene} data-earth-scene role="group" aria-label={out ? (inHouse ? IN_HOUSE : SAID) : undefined} aria-hidden={!out} tabIndex={-1} className="outline-none">
        <Desks spaces={spaces} windows={windows} onDesk={(n) => enter(() => onSpace(n))} />
        <Work known={known} running={running} onService={(name) => go({ at: "service", name })} />
        <Chats known={known} running={running} windows={windows} shown={shown} onChat={(id) => enter(() => onOpen(chatHref(id)))} onWindow={(key) => enter(() => onWindow(key))} />
        <Titles known={known} />
        {house ? <HouseThings finding={front !== null} house={house} services={known.shelf} memories={known.memories} waiting={waiting !== undefined} errands={errands} onOpen={(href) => enter(() => onOpen(href))} onChat={(id) => enter(() => (id ? onOpen(chatHref(id)) : waiting !== undefined && onSpace(waiting)))} /> : null}
        {view.at === "universe" && !front && !known.stations.length ? <Nothing>The services you install stand here.</Nothing> : null}
        <Foot field={field} out={out} typed={typed} none={typed !== "" && !front?.length} onType={setTyped} />
      </div>
      {bar ? createPortal(buttons, bar) : null}
    </>
  );
}
