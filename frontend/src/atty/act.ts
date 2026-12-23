// One act of the agent in one window of the desktop: landed where it points, though another
// window covers it, then shown (cursor.tsx), and the window it left. A point over a package's
// page belongs to that page, which is sealed from this one, so the act goes to it as a message
// and it lands the act itself (apps/bridge.ts); what the page shows is asked of it the same
// way. Typing and keys follow the last click in that window, as a person's do. A page has one
// focus, so the agent borrows it for the act and hands it back: the user types on where they
// were. A package's page takes most acts without it. Another site's page in a window (a YouTube player, a Google Doc) takes no act: the
// browser lets no page reach into it.
import { show } from "./cursor";
import { drawnAt, flat, flatUntil, tilted } from "./flat";
import { land, type Act, type Landed, type Look, type Sent } from "./land";
import { look, top, type Control, type Seen, type Under } from "./look";

/** A window as the server's Screen has it (vasishta/computer_use/call.py), less what the act landed on. */
export type Screen = Seen & { window: string | null; id: string | null; taken: boolean };

/** The pages that land acts: a package's, as the server serves them. */
const PACKAGE = "/api/agent/apps/";
/** A package's page answers at once; one built before it learned to never does. */
const ANSWER_MS = 1000;
/** A window has settled when two looks this far apart are the same. */
const STEP_MS = 200;
/** The most looks: a page that never rests, a clock or a game, is told as it is. */
const LOOKS = 8;

/** What an app opens over the windows of its workspace: its menus and dialogs. */
const OVER = "[role=dialog],[role=alertdialog],[role=menu],[role=listbox]";
/** The window each of them was opened from, by an act of the agent's. */
const opener = new WeakMap<Element, HTMLElement>();

/** What has the focus, and what is selected where the page keeps that itself: a field's own selection stays with it. */
type Held = { at: HTMLElement | null; range: Range | null };
/** Where typing goes in each window the agent worked: where its last click there landed. */
const places = new WeakMap<HTMLElement, Held>();
/** What the user had the focus on while the agent works; null once they press somewhere themselves. */
let user: Held | null = null;
/** Whether a thing is the agent's to have the focus on, in the act under way. */
let agents: (one: Element) => boolean = () => false;
/** The focus is being handed over: neither side is told, so no field closes or saves for having lost it. */
let quiet = false;
/** An act is landing, and has the focus until it has. */
let landing = false;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** What the page inside a window answers; null when that page takes no act. */
async function ask<Answer>(at: HTMLIFrameElement, act: Act | Look, focused = false): Promise<Answer | null> {
  const page = at.contentWindow;
  if (!page || !at.getAttribute("src")?.startsWith(PACKAGE)) return null;
  const { port1, port2 } = new MessageChannel();
  const answer = await new Promise<Answer | null>((resolve) => {
    port1.onmessage = (event: MessageEvent<Answer | null>) => resolve(event.data);
    setTimeout(() => resolve(null), ANSWER_MS);
    // "*": the sandboxed page has an opaque origin, so no named origin would match it.
    page.postMessage({ kind: "act", act, focused } satisfies Sent, "*", [port2]);
  });
  port1.close();
  return answer;
}

function hold(): Held {
  const on = document.activeElement;
  const at = on instanceof HTMLElement && on !== document.body ? on : null;
  const selection = getSelection();
  const own = at instanceof HTMLInputElement || at instanceof HTMLTextAreaElement;
  return { at, range: !own && selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : null };
}

function put({ at, range }: Held): void {
  quiet = true;
  if (at?.isConnected) at.focus({ preventScroll: true });
  else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  if (range?.startContainer.isConnected) {
    getSelection()?.removeAllRanges();
    getSelection()?.addRange(range);
  }
  quiet = false;
}

/** The user's focus, kept while the agent works on what is `its`. */
export function borrow(its: (one: Element) => boolean): void {
  user = hold();
  const { at } = user;
  // Both in one window: the focus moves there for the user too, so only the act itself gives it back.
  agents = at && its(at) ? () => false : its;
}

/** The focus back to the user, when the agent's window took it; where it was there is where its typing goes on. */
function giveBack(): void {
  const now = hold();
  if (!user || !now.at || !agents(now.at)) return;
  const at = now.at.closest<HTMLElement>("[data-os-window]") ?? opener.get(now.at.closest(OVER) ?? now.at);
  if (at) places.set(at, now);
  put(user);
}

/** The agent's work is over: from here the focus goes where the user takes it. */
export function finish(): void {
  giveBack();
  user = null;
}

/** A window in a workspace the user is not in took the focus with no act under way, as a dialog there that closed gives it back: it goes where it was. */
function refuse({ target, relatedTarget }: FocusEvent): void {
  if (!(target instanceof Element) || document.activeElement !== target || !target.closest("[data-os-behind]")) return;
  put({ at: relatedTarget instanceof HTMLElement && !relatedTarget.closest("[data-os-behind]") ? relatedTarget : null, range: null });
}

/** While the desktop shows: a handover is told to no field, what takes the focus late gives it back at once, and the user's own press ends what was kept for them. */
export function keepFocus(signal: AbortSignal): void {
  const heard = (event: Event) => {
    if (quiet) event.stopImmediatePropagation();
    else if (event.type === "focusin" && !landing) queueMicrotask(user ? giveBack : () => refuse(event as FocusEvent));
  };
  for (const name of ["focus", "blur", "focusin", "focusout"]) window.addEventListener(name, heard, { capture: true, signal });
  const pressed = (event: Event) => {
    if (event.isTrusted) user = null;
  };
  window.addEventListener("pointerdown", pressed, { capture: true, signal });
}

/** The menus and dialogs open over a window's workspace now, not one on its way out; the desktop's own, such as a question put to the user, stand in none. */
const overs = (at: Element) =>
  [...(at.closest("[data-os-workspace]")?.querySelectorAll<HTMLElement>(OVER) ?? [])].filter((one) => one.checkVisibility() && one.dataset.state !== "closed" && !one.closest("[data-os-window]") && !one.parentElement?.closest(OVER));

/** A window and what was opened from it; what was not there when the act began came of the act. */
function parts(at: HTMLElement, stood: Set<Element>): HTMLElement[] {
  const all = overs(at);
  for (const one of all) if (!stood.has(one) && !opener.has(one)) opener.set(one, at);
  return [at, ...all.filter((one) => opener.get(one) === at)];
}

/** What is at a point in a window, though another window covers it. */
const inside = (at: HTMLElement, stood: Set<Element>): Under => (x, y) => {
  const its = parts(at, stood);
  return document.elementsFromPoint(x, y).find((one) => its.some((part) => part.contains(one))) ?? null;
};

/** The act, landed by the page inside a window. */
async function sent(at: HTMLIFrameElement, act: Act): Promise<Landed | null> {
  const { x, y } = at.getBoundingClientRect();
  const its = "x" in act ? { ...act, x: act.x - x, y: act.y - y } : act;
  const first = await ask<Landed | "focus">(at, its);
  if (first === "focus") put({ at, range: null });
  const landed = first === "focus" ? await ask<Landed>(at, its, true) : first;
  return landed && { ...landed, x: landed.x + x, y: landed.y + y };
}

/** The act landed in the window, on the desktop's own page or the one it frames. */
async function landIn(at: HTMLElement, one: Act, under: Under): Promise<Landed | null> {
  // A window the user took over takes no act of the agent's, and a minimised one has nothing to act on.
  if (at.hasAttribute("data-window-taken") || !at.checkVisibility()) return null;
  const looks = one.kind === "move" || one.kind === "scroll";
  const place = places.get(at);
  if (!("x" in one) && !place) return null;
  const to = "x" in one ? under(one.x, one.y) : place?.at;
  if (to instanceof HTMLIFrameElement) {
    if (!looks) places.set(at, { at: to, range: null });
    return sent(to, one);
  }
  // A package's page keeps its own place: it is not handed the focus to leave it.
  if (!looks) put(place && !(place.at instanceof HTMLIFrameElement) ? place : { at: null, range: null });
  const landed = land(one, under);
  if (!looks) places.set(at, hold());
  return landed;
}

/** Land one act in a window, a point in it counted from its corner, and show it where the user can see it: what it
 *  landed on, null when nothing took it, and the window it left. The user's own focus is where it was. */
export async function act(at: HTMLElement, one: Act): Promise<{ landed: Landed | null; left: Screen }> {
  const stood = new Set<Element>(overs(at));
  const under = inside(at, stood);
  const { x, y } = flat(at, () => at.getBoundingClientRect());
  const on = "x" in one ? { ...one, x: one.x + x, y: one.y + y } : one;
  borrow((thing) => parts(at, stood).some((part) => part.contains(thing)));
  landing = true;
  const landed = await flat(at, () => landIn(at, on, under));
  landing = false;
  if (user) put(user);
  const point = landed ?? ("x" in on ? on : null);
  if (point && tilted(at)) {
    const spot = drawnAt(at, point);
    if (spot) show("x" in on ? { ...on, ...spot } : on, landed && { ...landed, ...spot });
  } else if (point && parts(at, stood).some((part) => part.contains(top(point.x, point.y)))) show(on, landed);
  const left = await seen(at, stood);
  finish();
  return { landed, left };
}

/** What a window's page shows, its points as the desktop's; a control under something of the window's own is left out. */
async function within(at: HTMLIFrameElement, under: Under): Promise<Seen> {
  const seen = await ask<Seen>(at, { kind: "look" });
  return flat(at.closest("[data-os-window]") ?? at, () => {
    const box = at.getBoundingClientRect();
    const placed = (seen?.controls ?? []).map((one): Control => ({ ...one, x: Math.round(one.x + box.x), y: Math.round(one.y + box.y) }));
    return { text: seen?.text ?? "", controls: placed.filter((one) => under(one.x, one.y) === at) };
  });
}

/** The window in front once it has settled; nothing when none is open. */
export async function screen(): Promise<Screen> {
  const front = document.querySelector<HTMLElement>("[data-os-window][data-focused]");
  return front ? seen(front) : { window: null, id: null, taken: false, text: "", controls: [] };
}

/** One window by the id the agent names it by; null when it is not open. */
export const windowOf = (id: string) => document.querySelector<HTMLElement>(`[data-os-window][data-window-key="${CSS.escape(id)}"]`);

/** One window as it is now, wherever it stands: its words and controls, those of the pages inside it and of what it opened, each point counted from its corner. */
async function inWindow(at: HTMLElement, stood: Set<Element>): Promise<Screen> {
  const under = inside(at, stood);
  const frames = [...at.querySelectorAll("iframe")].filter((one) => one.checkVisibility());
  const own = flat(at, () => parts(at, stood).map((one) => look(one, under)));
  const all = [...own, ...(await Promise.all(frames.map((one) => within(one, under))))];
  const box = flat(at, () => at.getBoundingClientRect());
  return {
    window: at.getAttribute("aria-label"),
    id: at.getAttribute("data-window-key"),
    taken: at.hasAttribute("data-window-taken"),
    text: all.map((one) => one.text).filter(Boolean).join("\n"),
    controls: all.flatMap((one) => one.controls).map((one) => ({ ...one, x: Math.round(one.x - box.x), y: Math.round(one.y - box.y) })),
  };
}

/** One window once it has settled; `stood` is what was open over the windows before the act, all there is now when none was. */
export async function seen(at: HTMLElement, stood = new Set<Element>(overs(at))): Promise<Screen> {
  await wait(STEP_MS);
  let last = await inWindow(at, stood);
  for (let n = 1; n < LOOKS; n += 1) {
    await wait(STEP_MS);
    const next = await inWindow(at, stood);
    const same = JSON.stringify(next) === JSON.stringify(last);
    last = next;
    if (same) break;
  }
  return last;
}

/** The desktop app's one way to a picture of a part of its page (desktop/src/chrome/splash-preload.cjs). */
type Pictures = { picture: (box: { x: number; y: number; width: number; height: number }) => Promise<string | null> };

/** The desktop app's hand for pictures; none in a plain browser. */
export const pictures = () => (window as unknown as { vasishta?: Pictures }).vasishta;

/** A picture of one window as base64 PNG; null in a plain browser, which takes no picture of itself. */
export async function picture(at: HTMLElement): Promise<string | null> {
  const app = pictures();
  if (!app) return null;
  return flatUntil(at, async () => {
    const box = at.getBoundingClientRect();
    return app.picture({ x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) });
  });
}
