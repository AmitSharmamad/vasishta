"use client";

// Earth's scene: the desktop hangs in orbit, and you can step back from it. One step out is the
// universe: the agent is the light in the middle, the services it works with stand over it, your
// workspaces lie before it, and each call passes between them as it is made. Another step out are
// your chats by day. The desktop itself is the near end of it, and is as it always was.
import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { chatHref } from "@/components/os/links";
import type { SceneProps } from "../scene";
import { BarButtons } from "./bar";
import { Foot } from "./foot";
import { useKeys, useLook, useWheel, type Way } from "./hands";
import { Chats, Desks, Titles, Work } from "./outside";
import { Nothing } from "./parts";
import type { Size } from "./places";
import { useFound } from "./use-found";
import { useSky } from "./use-sky";
import { useKnown, useTold } from "./use-standing";
import { focusNext, useFocus, useView } from "./use-view";
import { DESKTOP, UNIVERSE, stepFrom, type View } from "./views";
import "./scene.css";

/** The desk's size until it is measured. */
const FIRST: Size = { width: 1440, height: 820 };
const SAID = "Outside the desktop. Arrow keys go from thing to thing, Enter goes in, Escape comes back.";

export function EarthScene(given: SceneProps) {
  const { desk, bar, covered, arrivals, windows, spaces, running, onSpace, onWindow, onOpen } = given;
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [view, setView] = useView(arrivals);
  const [size, setSize] = useState(FIRST);
  const out = view.at !== "desktop";
  const known = useKnown(view, given);
  const { typed, setTyped, offered, front, shown, clear, take } = useFound(windows, known.chats);
  const { flight, drawn } = useSky(desk, canvas, useTold(view, size, known, front, given), setSize);

  const go = (to: View) => {
    clear();
    setView(to);
  };
  /** Home to the desktop, and there to what was gone into. */
  const enter = (there: () => void) => {
    go(DESKTOP);
    there();
  };
  const step = (way: Way) => go(stepFrom(view, way));
  useFocus(scene, out);
  useLook(desk, flight, out);
  useWheel(desk, out, (way, at) => {
    const choice = way === "in" ? at.closest<HTMLElement>("[data-earth-choice]") : null;
    if (choice) choice.click();
    else step(way);
  });
  useKeys(out, {
    onStep: step,
    onNext: (by) => focusNext(desk.current, by),
    onBack: () => (front ? clear() : step("in")),
    onType: () => field.current?.focus({ preventScroll: true }),
  });

  const buttons = (
    <BarButtons
      view={view}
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
      <div ref={scene} data-earth-scene role="group" aria-label={out ? SAID : undefined} aria-hidden={!out} tabIndex={-1} className="outline-none">
        <Desks spaces={spaces} windows={windows} onDesk={(n) => enter(() => onSpace(n))} />
        <Work known={known} running={running} onService={(name) => go({ at: "service", name })} />
        <Chats known={known} running={running} windows={windows} shown={shown} onChat={(id) => enter(() => onOpen(chatHref(id)))} onWindow={(key) => enter(() => onWindow(key))} />
        <Titles known={known} />
        {view.at === "universe" && !front && !known.stations.length ? <Nothing>The services you install stand here.</Nothing> : null}
        <Foot field={field} out={out} typed={typed} none={typed !== "" && !front?.length} onType={setTyped} />
      </div>
      {bar ? createPortal(buttons, bar) : null}
    </>
  );
}
