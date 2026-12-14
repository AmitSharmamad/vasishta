// The desktop's end of the agent's computer use tools (vasishta/computer_use): one socket to
// the server for as long as the desktop shows. Down it come the acts, one at a time; up it go
// the screen after each, and the desktop's list of windows when the socket opens and each time
// the list changes, which the server keeps as the rows ps lists. One page of a user is
// connected: the last that connected. A page told another connected stops, and connects again
// when the user comes back to it.
import { useEffect } from "react";
import { act, picture, screen, seen, windowOf, type Screen } from "./act";
import { told } from "./cursor";
import type { Act } from "./land";
import { handsOf, watch, windows, type Opening } from "./windows";

const SOCKET = "/api/agent/desktop";
/** How long before connecting again to a server that went, as one that restarts. */
const AGAIN_MS = 3000;
/** The server's close code for a page let go because another page of the user connected. */
const ELSEWHERE = 4009;
/** A window opens, flies out of its button and settles within this. */
const OPENED_MS = 900;
/** A window closes, or comes to the front for its picture, within this. */
const MOVED_MS = 400;

type Mouse = { action: "move" | "click" | "double_click" | "right_click"; x: number; y: number } | { action: "scroll"; x: number; y: number; scroll_y: number };
type Keyboard = { text: string; keys: string[] };
type Asked =
  | { id: string; tool: "mouse"; call: Mouse }
  | { id: string; tool: "keyboard"; call: Keyboard }
  | { id: string; tool: "open"; call: Opening }
  | { id: string; tool: "see"; call: { window: string; image: boolean } }
  | { id: string; tool: "close"; call: { window: string } };
/** What the page answers an act with: the screen, and a picture when one was asked. */
type Answered = { screen: Screen & { landed: string | null }; picture?: string | null };

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** How long a band of light takes to sweep a window that is read (app/motion.css agent-sweep). */
const SWEEP_MS = 1100;
/** A shutter's flash for a picture (app/motion.css agent-shutter). */
const SHUTTER_MS = 350;
/** A window of the user's stays lit this long after the agent's last look or act in it. */
const LIT_MS = 1600;

/** A mark on a window for a while: the sweep, the shutter, or the light on a window of the user's. */
function mark(at: Element | null, name: "data-agent-seeing" | "data-agent-picture" | "data-agent-lit", ms: number): void {
  if (!at) return;
  at.removeAttribute(name);
  // A fresh mark starts its animation again.
  void (at as HTMLElement).offsetWidth;
  at.setAttribute(name, "");
  const timers = lights.get(at) ?? {};
  clearTimeout(timers[name]);
  timers[name] = setTimeout(() => at.removeAttribute(name), ms);
  lights.set(at, timers);
}
const lights = new WeakMap<Element, Partial<Record<string, ReturnType<typeof setTimeout>>>>();

/** A window the agent works in that is the user's, not one in its pane, is lit where it stands. */
function light(at: Element | null): void {
  if (at && !at.hasAttribute("data-docked")) mark(at, "data-agent-lit", LIT_MS);
}

/** The tool's call as the act the page lands. */
function actOf(call: Mouse | Keyboard): Act {
  if ("action" in call) return call.action === "scroll" ? { kind: "scroll", x: call.x, y: call.y, scroll_y: call.scroll_y } : { kind: call.action, x: call.x, y: call.y };
  return call.keys.length ? { kind: "key", keys: call.text ? [...call.keys, call.text] : call.keys } : { kind: "type", text: call.text };
}

/** A window's name as its button in the bar says it. */
const titleOf = (id: string) => windows().find((one) => one.id === id)?.title ?? "";

/** The middle of a window, where the agent's pointer shows what it did to it. */
function middle(at: HTMLElement | null): { x: number; y: number } {
  const box = at?.getBoundingClientRect();
  return box ? { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) } : { x: innerWidth / 2, y: innerHeight / 2 };
}

/** What the window looks like now, as the server takes it: its words and controls, and its picture when asked. */
async function look(id: string, image: boolean): Promise<Answered> {
  const at = windowOf(id);
  if (!at) return { screen: { landed: null, ...(await screen()) } };
  told("see", titleOf(id), middle(at));
  light(at);
  mark(at, "data-agent-seeing", SWEEP_MS);
  const [words] = await Promise.all([seen(at), wait(SWEEP_MS)]);
  if (!image) return { screen: { landed: null, ...words } };
  // A picture is of what shows: the window comes to the front for it, and the one before goes back.
  const was = handsOf()?.raise(id) ?? null;
  await wait(MOVED_MS);
  const taken = await picture(at);
  mark(at, "data-agent-picture", SHUTTER_MS);
  await wait(SHUTTER_MS);
  if (was && was !== id) handsOf()?.raise(was);
  return { screen: { landed: null, ...words }, picture: taken };
}

async function answer(asked: Asked, send: (body: object) => void): Promise<Answered> {
  if (asked.tool === "mouse" || asked.tool === "keyboard") {
    const one = actOf(asked.call);
    light("x" in one ? (document.elementFromPoint(one.x, one.y)?.closest("[data-os-window]") ?? null) : document.querySelector("[data-os-window][data-focused]"));
    const landed = await act(one);
    return { screen: { landed: landed && landed.name, ...(await screen()) } };
  }
  if (asked.tool === "see") return look(asked.call.window, asked.call.image);
  if (asked.tool === "open") {
    const id = handsOf()?.open(asked.call) ?? null;
    await wait(OPENED_MS);
    if (!id) return { screen: { landed: null, ...(await screen()), id: null } };
    const at = windowOf(id);
    told("open", titleOf(id), middle(at));
    // The server finds the window by its row, so the list goes before the answer.
    send({ kind: "windows", windows: windows() });
    return { screen: { landed: null, ...(at ? await seen(at) : await screen()) } };
  }
  const at = windowOf(asked.call.window);
  told("close", titleOf(asked.call.window), middle(at));
  // A window the user took over may hold their work: it stays open.
  if (!at?.hasAttribute("data-window-taken")) handsOf()?.close(asked.call.window);
  await wait(MOVED_MS);
  send({ kind: "windows", windows: windows() });
  return { screen: { landed: null, ...(await screen()) } };
}

/** The socket for as long as the page keeps it; resolves when it closes, with the code it closed with. */
function connect(signal: AbortSignal): Promise<number> {
  const scheme = location.protocol === "https:" ? "wss" : "ws";
  const socket = new WebSocket(`${scheme}://${location.host}${SOCKET}`);
  const send = (body: object) => {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(body));
  };
  let unwatch = () => {};
  // One act at a time, in the order they came.
  let queue = Promise.resolve();
  socket.onopen = () => {
    send({ kind: "windows", windows: windows() });
    unwatch = watch((list) => send({ kind: "windows", windows: list }));
  };
  socket.onmessage = (event: MessageEvent<string>) => {
    const asked = JSON.parse(event.data) as Asked;
    queue = queue.then(async () => {
      const done = await answer(asked, send).catch(async () => ({ screen: { landed: null, ...(await screen()) } }));
      send({ kind: "screen", act: asked.id, ...done });
    });
  };
  signal.addEventListener("abort", () => socket.close());
  return new Promise((resolve) => {
    socket.onclose = (event) => {
      unwatch();
      resolve(event.code);
    };
  });
}

async function listen(signal: AbortSignal): Promise<void> {
  while (!signal.aborted) {
    const code = await connect(signal);
    if (code === ELSEWHERE && !document.hasFocus()) return;
    if (!signal.aborted) await wait(AGAIN_MS);
  }
}

/** While the desktop shows, the agent's acts land on it. */
export function useActs(): void {
  useEffect(() => {
    const gone = new AbortController();
    let listening = false;
    const start = () => {
      if (listening || gone.signal.aborted) return;
      listening = true;
      void listen(gone.signal).finally(() => {
        listening = false;
      });
    };
    start();
    window.addEventListener("focus", start, { signal: gone.signal });
    return () => gone.abort();
  }, []);
}
