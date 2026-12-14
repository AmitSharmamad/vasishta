// One act of the agent on the desktop: landed where it points, then shown
// (cursor.tsx), and the screen it left. A point over a package's window belongs to the
// package's page, which is sealed from this one, so the act goes to it as a message and
// it lands the act itself (apps/bridge.ts); what the page shows is asked of it the same
// way. Typing and keys follow the last click, as a person's do, wherever the user's own
// focus went since. Another site's page in a window (a YouTube player, a Google Doc)
// takes no act: the browser lets no page reach into it.
import { show } from "./cursor";
import { land, type Act, type Landed, type Look } from "./land";
import { look, type Control, type Seen } from "./look";

/** The desktop as the server's Screen has it (vasishta/computer_use/call.py), less what the act landed on. */
export type Screen = Seen & { window: string | null; id: string | null };

/** The pages that land acts: a package's, as the server serves them. */
const PACKAGE = "/api/agent/apps/";
/** A package's page answers at once; one built before it learned to never does. */
const ANSWER_MS = 1000;
/** The screen has settled when two looks this far apart are the same. */
const STEP_MS = 200;
/** The most looks: a page that never rests, a clock or a game, is told as it is. */
const LOOKS = 8;

/** The window's page the last click went to; null when it was the desktop's own. */
let frame: HTMLIFrameElement | null = null;
/** What had the desktop's focus after the last act. */
let focused: Element | null = null;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** What the page inside a window answers; null when that page takes no act. */
async function ask<Answer>(at: HTMLIFrameElement, act: Act | Look): Promise<Answer | null> {
  const page = at.contentWindow;
  if (!page || !at.getAttribute("src")?.startsWith(PACKAGE)) return null;
  const { port1, port2 } = new MessageChannel();
  const answer = await new Promise<Answer | null>((resolve) => {
    port1.onmessage = (event: MessageEvent<Answer | null>) => resolve(event.data);
    setTimeout(() => resolve(null), ANSWER_MS);
    // "*": the sandboxed page has an opaque origin, so no named origin would match it.
    page.postMessage({ kind: "act", act }, "*", [port2]);
  });
  port1.close();
  return answer;
}

/** The act, landed by the page inside a window. */
async function inside(at: HTMLIFrameElement, act: Act): Promise<Landed | null> {
  const { x, y } = at.getBoundingClientRect();
  const landed = await ask<Landed>(at, "x" in act ? { ...act, x: act.x - x, y: act.y - y } : act);
  return landed && { ...landed, x: landed.x + x, y: landed.y + y };
}

/** Land one act and show it; what it landed on, or null when nothing took it. */
export async function act(one: Act): Promise<Landed | null> {
  let at = frame;
  if ("x" in one) {
    const under = document.elementFromPoint(one.x, one.y);
    // A window the user took over in the agent's pane takes no act of the agent's.
    if (under?.closest("[data-window-taken]")) return null;
    at = under instanceof HTMLIFrameElement ? under : null;
  } else if ((frame ?? focused)?.closest("[data-window-taken]")) return null;
  if (one.kind !== "move" && one.kind !== "scroll") {
    frame = at;
    // As a person's click does: the browser types only into the page that has the focus.
    if (frame?.isConnected) frame.focus();
    else if (!("x" in one) && focused instanceof HTMLElement && focused.isConnected) focused.focus({ preventScroll: true });
  }
  const landed = at?.isConnected ? await inside(at, one) : land(one);
  show(one, landed);
  return landed;
}

/** What a window's page shows, its points as the desktop's; a control another window covers is left out. */
async function within(at: HTMLIFrameElement): Promise<Seen & { at: HTMLIFrameElement }> {
  const seen = await ask<Seen>(at, { kind: "look" });
  const box = at.getBoundingClientRect();
  const placed = (seen?.controls ?? []).map((one): Control => ({ ...one, x: Math.round(one.x + box.x), y: Math.round(one.y + box.y) }));
  return { at, text: seen?.text ?? "", controls: placed.filter((one) => document.elementFromPoint(one.x, one.y) === at) };
}

async function once(): Promise<Screen> {
  const front = document.querySelector("[data-os-window][data-focused]");
  const own = look();
  const frames = [...document.querySelectorAll("iframe")].filter((one) => one.checkVisibility());
  const pages = await Promise.all(frames.map(within));
  return {
    window: front?.getAttribute("aria-label") ?? null,
    id: front?.getAttribute("data-window-key") ?? null,
    text: [own.text, ...pages.filter((one) => front?.contains(one.at)).map((one) => one.text)].filter(Boolean).join("\n"),
    controls: [...own.controls, ...pages.flatMap((one) => one.controls)],
  };
}

/** The screen once it has settled after an act. */
export async function screen(): Promise<Screen> {
  await wait(STEP_MS);
  let seen = await once();
  for (let n = 1; n < LOOKS; n += 1) {
    await wait(STEP_MS);
    const next = await once();
    const same = JSON.stringify(next) === JSON.stringify(seen);
    seen = next;
    if (same) break;
  }
  if (!frame) focused = document.activeElement;
  return seen;
}

/** One window by the id the agent names it by; null when it is not open. */
export const windowOf = (id: string) => document.querySelector<HTMLElement>(`[data-os-window][data-window-key="${CSS.escape(id)}"]`);

/** One window as it is now, wherever it stands: its words and controls, and those of the pages inside it. */
async function inWindow(at: HTMLElement): Promise<Screen> {
  const own = look(at);
  const frames = [...at.querySelectorAll("iframe")].filter((one) => one.checkVisibility());
  const pages = await Promise.all(frames.map(within));
  return {
    window: at.getAttribute("aria-label"),
    id: at.getAttribute("data-window-key"),
    text: [own.text, ...pages.map((one) => one.text)].filter(Boolean).join("\n"),
    controls: [...own.controls, ...pages.flatMap((one) => one.controls)],
  };
}

/** One window once it has settled, as the screen after an act is. */
export async function seen(at: HTMLElement): Promise<Screen> {
  await wait(STEP_MS);
  let last = await inWindow(at);
  for (let n = 1; n < LOOKS; n += 1) {
    await wait(STEP_MS);
    const next = await inWindow(at);
    const same = JSON.stringify(next) === JSON.stringify(last);
    last = next;
    if (same) break;
  }
  return last;
}

/** The desktop app's one way to a picture of a part of its page (desktop/src/chrome/splash-preload.cjs). */
type Pictures = { picture: (box: { x: number; y: number; width: number; height: number }) => Promise<string | null> };

/** A picture of one window as base64 PNG; null in a plain browser, which takes no picture of itself. */
export async function picture(at: HTMLElement): Promise<string | null> {
  const app = (window as unknown as { vasishta?: Pictures }).vasishta;
  if (!app) return null;
  const box = at.getBoundingClientRect();
  return app.picture({ x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) });
}
