// One act of the agent, landed on the page this runs in: a move, a click or a scroll at
// a point, text typed into the field that has the focus, or keys pressed there. The
// desktop's own page lands acts with it (act.ts), and so does every package's page,
// through the one bridge they share (apps/bridge.ts), so no app holds code of its own
// for the agent.
// A page's script can send the events of a click and a key but not what the browser
// does after them, so the few keys a form is worked with do it here. A look is no act:
// it answers what the page shows (look.ts).
import { FOCUSABLE, look, nameOf, type Seen } from "./look";

export type Act =
  | { kind: "move" | "click" | "double_click" | "right_click"; x: number; y: number }
  /** Down is positive. */
  | { kind: "scroll"; x: number; y: number; scroll_y: number }
  | { kind: "type"; text: string }
  /** The keys held together, as KeyboardEvent.key names them, the one pressed last: ["Meta", "a"]. */
  | { kind: "key"; keys: string[] };

export type Look = { kind: "look" };

/** What an act landed on: its name as a screen reader says it, whether it is a password, and where it is. */
export type Landed = { name: string; secret: boolean; x: number; y: number };

/** What is pressed by Enter and Space. */
const PRESSED = "button,summary,[role=button],input[type=checkbox],input[type=radio]";
/** The fields whose text is one whole value, so it is set and not inserted. */
const WHOLE = new Set(["date", "time", "datetime-local", "month", "week", "color", "range"]);

/** What the pointer was last moved over: it is left when the pointer goes on. */
let over: Element | null = null;

/** Where a thing is, as its name and a point on it. */
function landed(at: Element, point?: { x: number; y: number }): Landed {
  const box = at.getBoundingClientRect();
  return { name: nameOf(at), secret: at instanceof HTMLInputElement && at.type === "password", ...(point ?? { x: box.x + box.width / 3, y: box.y + box.height / 2 }) };
}

/** A press and release at a point; the second of a double click says it is the second. */
function click(x: number, y: number, detail = 1): Landed | null {
  const at = document.elementFromPoint(x, y);
  if (!at) return null;
  const on = landed(at, { x, y });
  const mouse = { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, detail };
  const pointer = { ...mouse, pointerId: 1, pointerType: "mouse", isPrimary: true };
  at.dispatchEvent(new PointerEvent("pointermove", pointer));
  at.dispatchEvent(new PointerEvent("pointerdown", { ...pointer, buttons: 1 }));
  if (at.dispatchEvent(new MouseEvent("mousedown", { ...mouse, buttons: 1 }))) {
    const field = at.closest("label")?.control ?? at.closest<HTMLElement>(FOCUSABLE);
    if (field) field.focus({ preventScroll: true });
    else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }
  // The press may have put something else under the pointer, a menu or a dialog: it is let go there, and that is no click.
  const up = document.elementFromPoint(x, y) ?? document.body;
  up.dispatchEvent(new PointerEvent("pointerup", pointer));
  up.dispatchEvent(new MouseEvent("mouseup", mouse));
  if (up === at) at.dispatchEvent(new PointerEvent("click", pointer));
  return on;
}

function twice(x: number, y: number): Landed | null {
  const on = click(x, y);
  click(x, y, 2);
  document.elementFromPoint(x, y)?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, detail: 2 }));
  return on;
}

/** The right button: what it does is the page's own menu, since a script cannot open the browser's. */
function menu(x: number, y: number): Landed | null {
  const at = document.elementFromPoint(x, y);
  if (!at) return null;
  const on = landed(at, { x, y });
  const mouse = { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, button: 2 };
  const pointer = { ...mouse, pointerId: 1, pointerType: "mouse", isPrimary: true };
  at.dispatchEvent(new PointerEvent("pointerdown", { ...pointer, buttons: 2 }));
  at.dispatchEvent(new MouseEvent("mousedown", { ...mouse, buttons: 2 }));
  at.dispatchEvent(new PointerEvent("pointerup", pointer));
  at.dispatchEvent(new MouseEvent("mouseup", mouse));
  at.dispatchEvent(new PointerEvent("contextmenu", pointer));
  return on;
}

function hover(x: number, y: number): Landed | null {
  const at = document.elementFromPoint(x, y);
  if (!at) return null;
  const mouse = { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y };
  const pointer = { ...mouse, pointerId: 1, pointerType: "mouse", isPrimary: true };
  if (at !== over) {
    over?.dispatchEvent(new PointerEvent("pointerout", { ...pointer, relatedTarget: at }));
    over?.dispatchEvent(new MouseEvent("mouseout", { ...mouse, relatedTarget: at }));
    at.dispatchEvent(new PointerEvent("pointerover", { ...pointer, relatedTarget: over }));
    at.dispatchEvent(new MouseEvent("mouseover", { ...mouse, relatedTarget: over }));
    over = at;
  }
  at.dispatchEvent(new PointerEvent("pointermove", pointer));
  at.dispatchEvent(new MouseEvent("mousemove", mouse));
  return landed(at, { x, y });
}

/** The nearest thing at the point that can still go that way, scrolled; null when nothing there can. */
function scroll(x: number, y: number, top: number): Landed | null {
  const at = document.elementFromPoint(x, y);
  const wheel = { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, deltaY: top };
  if (at && !at.dispatchEvent(new WheelEvent("wheel", wheel))) return landed(at, { x, y });
  for (let one = at; one; one = one.parentElement) {
    if (one !== document.scrollingElement && !["auto", "scroll"].includes(getComputedStyle(one).overflowY)) continue;
    const was = one.scrollTop;
    one.scrollBy({ top, behavior: "instant" });
    if (one.scrollTop !== was) return landed(one, { x, y });
  }
  return null;
}

/** Text into the field with the focus, over what is selected in it; false when nothing there takes text. */
function insert(at: Element, text: string): boolean {
  if (at instanceof HTMLInputElement && WHOLE.has(at.type)) {
    // The prototype's own setter: React keeps one on the field itself, and would miss the change.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(at, text);
    at.dispatchEvent(new Event("input", { bubbles: true }));
    at.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }
  return document.execCommand("insertText", false, text);
}

/** The focus to the next thing that takes it, or the one before, around the page's end. */
function move(from: Element, back: boolean): void {
  const all = [...document.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((one) => one.tabIndex >= 0 && !one.matches(":disabled") && one.checkVisibility({ visibilityProperty: true }));
  const next = all[(all.indexOf(from as HTMLElement) + (back ? -1 : 1) + all.length) % all.length];
  next?.focus();
  if (next instanceof HTMLInputElement) next.select();
}

/** What the browser does after a key the page let pass. */
function after(at: Element, key: string, held: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }): void {
  if (held.ctrlKey || held.metaKey) {
    if (key.toLowerCase() === "a") document.execCommand("selectAll");
    return;
  }
  if (key === "Tab") move(at, held.shiftKey);
  else if (key === "Backspace") document.execCommand("delete");
  else if (key === "Delete") document.execCommand("forwardDelete");
  else if ((key === "Enter" && at.matches("a[href]")) || ((key === "Enter" || key === " ") && at.matches(PRESSED))) (at as HTMLElement).click();
  else if (key === "Enter" && at instanceof HTMLInputElement) at.form?.requestSubmit();
  else if (key === "Enter") document.execCommand("insertLineBreak");
  else if (key.length === 1 && !held.altKey) insert(at, key);
}

/** The key's place on the keyboard, which games read. */
function codeOf(key: string): string {
  if (key === " ") return "Space";
  if (key.length !== 1) return key;
  return key >= "0" && key <= "9" ? `Digit${key}` : `Key${key.toUpperCase()}`;
}

function press(keys: string[]): Landed {
  const key = keys.at(-1) ?? "";
  const held = { ctrlKey: keys.includes("Control"), metaKey: keys.includes("Meta"), shiftKey: keys.includes("Shift"), altKey: keys.includes("Alt") };
  const event = { key, code: codeOf(key), bubbles: true, cancelable: true, composed: true, view: window, ...held };
  const at = document.activeElement ?? document.body;
  if (at.dispatchEvent(new KeyboardEvent("keydown", event))) after(at, key, held);
  const now = document.activeElement ?? document.body;
  now.dispatchEvent(new KeyboardEvent("keyup", event));
  return landed(now);
}

/** What the pointer does at a point. */
const POINTED = { move: hover, click: (x: number, y: number) => click(x, y), double_click: twice, right_click: menu };

/** The act on this page, and what it landed on; null when there was nothing there for it. */
export function land(act: Act): Landed | null;
export function land(act: Look): Seen;
export function land(act: Act | Look): Landed | Seen | null {
  if (act.kind === "look") return look();
  if (act.kind === "scroll") return scroll(act.x, act.y, act.scroll_y);
  if (act.kind === "key") return press(act.keys);
  if (act.kind !== "type") return POINTED[act.kind](act.x, act.y);
  const at = document.activeElement ?? document.body;
  return insert(at, act.text) ? landed(at) : null;
}
