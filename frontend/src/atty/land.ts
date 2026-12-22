// One act of the agent, landed on the page this runs in: a move, a click or a scroll at
// a point, text typed into the field that has the focus, or keys pressed there. The
// desktop's own page lands acts with it (act.ts), and so does every package's page,
// through the one bridge they share (apps/bridge.ts), so no app holds code of its own
// for the agent.
// A page's script can send the events of a click and a key but not what the browser
// does after them, so the few keys a form is worked with do it here. A look is no act:
// it answers what the page shows (look.ts).
import { FOCUSABLE, look, nameOf, top, type Seen, type Under } from "./look";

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

/** Who has the focus in this page for the agent, and how what has it is edited. */
type Focus = {
  on: () => Element;
  to: (field: HTMLElement | null) => void;
  /** False when nothing there takes it. */
  edit: (at: Element, how: "insertText" | "insertLineBreak" | "delete" | "forwardDelete" | "selectAll", text?: string) => boolean;
};

/** The page's own focus, where the browser does the editing. */
const OWN: Focus = {
  on: () => document.activeElement ?? document.body,
  to: (field) => {
    place = field;
    if (field) field.focus({ preventScroll: true });
    else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  },
  edit: (_, how, text) => document.execCommand(how, false, text),
};

/** What the agent's last click in this page was on, which its typing goes to though the user's focus is elsewhere. */
let place: HTMLElement | null = null;
/** The field the agent selected whole: one of email or numbers does not say what is selected in it. */
let whole: Element | null = null;

const isField = (at: Element): at is HTMLInputElement | HTMLTextAreaElement => at instanceof HTMLInputElement || at instanceof HTMLTextAreaElement;

/** Text over a part of a field, and the page told as of any typing. */
function splice(at: HTMLInputElement | HTMLTextAreaElement, text: string, from: number, to: number): boolean {
  const room = at.maxLength < 0 ? text.length : at.maxLength - at.value.length + to - from;
  const put = text.slice(0, Math.max(0, room));
  const value = at.value.slice(0, from) + put + at.value.slice(to);
  // The prototype's own setter, as in insert.
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(at), "value")?.set?.call(at, value);
  if (at.selectionStart !== null) at.setSelectionRange(from + put.length, from + put.length);
  at.dispatchEvent(new InputEvent("input", { bubbles: true, data: put || null }));
  return true;
}

/** No focus of the page's: the user has it somewhere else, and keeps it. The fields are told and edited as if they had it. */
const APART: Focus = {
  on: () => (place?.isConnected ? place : document.body),
  to: (field) => {
    const was = place;
    if (field === was) return;
    place = field;
    for (const name of ["blur", "focusout"]) was?.dispatchEvent(new FocusEvent(name, { bubbles: name === "focusout", relatedTarget: field }));
    for (const name of ["focus", "focusin"]) field?.dispatchEvent(new FocusEvent(name, { bubbles: name === "focusin", relatedTarget: was }));
  },
  edit: (at, how, text = "\n") => {
    if (!isField(at) || at.readOnly || at.disabled) return false;
    const all = whole === at;
    whole = null;
    const end = at.value.length;
    const [from, to] = all ? [0, end] : [at.selectionStart ?? end, at.selectionEnd ?? end];
    if (how === "selectAll") {
      at.select();
      whole = at;
      return true;
    }
    if (how === "delete") return splice(at, "", from === to ? Math.max(0, from - 1) : from, to);
    if (how === "forwardDelete") return splice(at, "", from, from === to ? Math.min(end, to + 1) : to);
    return splice(at, text, from, to);
  },
};

/** Whether the agent has worked this page. */
let worked = false;

/** A package's page asks its own document what has the focus, to keep a field from being redrawn while it is typed in,
 *  and moves the focus as it works: while the user's is elsewhere, both are of the agent's place. */
export function standIn(): void {
  const { focus: take, blur: leave } = HTMLElement.prototype;
  const own = Object.getOwnPropertyDescriptor(Document.prototype, "activeElement")?.get;
  const apart = () => worked && !document.hasFocus();
  Object.defineProperty(document, "activeElement", { configurable: true, get: () => (apart() && place?.isConnected ? place : own?.call(document)) });
  HTMLElement.prototype.focus = function (options) {
    if (apart() && this.matches(FOCUSABLE) && !this.matches(":disabled")) APART.to(this);
    else take.call(this, options);
  };
  HTMLElement.prototype.blur = function () {
    if (apart() && this === place) APART.to(null);
    else leave.call(this);
  };
}

/** Whose focus the act under way goes by. */
let focus = OWN;

/** Where a thing is, as its name and a point on it. */
function landed(at: Element, point?: { x: number; y: number }): Landed {
  const box = at.getBoundingClientRect();
  return { name: nameOf(at), secret: at instanceof HTMLInputElement && at.type === "password", ...(point ?? { x: box.x + box.width / 3, y: box.y + box.height / 2 }) };
}

/** A press and release at a point; the second of a double click says it is the second. */
function click(x: number, y: number, under: Under, detail = 1): Landed | null {
  const at = under(x, y);
  if (!at) return null;
  const on = landed(at, { x, y });
  const mouse = { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, detail };
  const pointer = { ...mouse, pointerId: 1, pointerType: "mouse", isPrimary: true };
  at.dispatchEvent(new PointerEvent("pointermove", pointer));
  at.dispatchEvent(new PointerEvent("pointerdown", { ...pointer, buttons: 1 }));
  if (at.dispatchEvent(new MouseEvent("mousedown", { ...mouse, buttons: 1 }))) {
    const field = at.closest("label")?.control ?? at.closest<HTMLElement>(FOCUSABLE);
    whole = null;
    focus.to(field ?? null);
  }
  // The press may have put something else under the pointer, a menu or a dialog: it is let go there, and that is no click.
  const up = under(x, y) ?? document.body;
  up.dispatchEvent(new PointerEvent("pointerup", pointer));
  up.dispatchEvent(new MouseEvent("mouseup", mouse));
  if (up === at) at.dispatchEvent(new PointerEvent("click", pointer));
  return on;
}

function twice(x: number, y: number, under: Under): Landed | null {
  const on = click(x, y, under);
  click(x, y, under, 2);
  under(x, y)?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, detail: 2 }));
  return on;
}

/** The right button: what it does is the page's own menu, since a script cannot open the browser's. */
function menu(x: number, y: number, under: Under): Landed | null {
  const at = under(x, y);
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

function hover(x: number, y: number, under: Under): Landed | null {
  const at = under(x, y);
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
function scroll(x: number, y: number, by: number, under: Under): Landed | null {
  const at = under(x, y);
  const wheel = { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, deltaY: by };
  if (at && !at.dispatchEvent(new WheelEvent("wheel", wheel))) return landed(at, { x, y });
  for (let one = at; one; one = one.parentElement) {
    if (one !== document.scrollingElement && !["auto", "scroll"].includes(getComputedStyle(one).overflowY)) continue;
    const was = one.scrollTop;
    one.scrollBy({ top: by, behavior: "instant" });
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
  return focus.edit(at, "insertText", text);
}

/** The focus to the next thing that takes it, or the one before, around the end of its window, or of the page. */
function move(from: Element, back: boolean): void {
  const all = [...(from.closest("[data-os-window]") ?? document).querySelectorAll<HTMLElement>(FOCUSABLE)].filter((one) => one.tabIndex >= 0 && !one.matches(":disabled") && one.checkVisibility({ visibilityProperty: true }));
  const next = all[(all.indexOf(from as HTMLElement) + (back ? -1 : 1) + all.length) % all.length];
  focus.to(next ?? null);
  if (next instanceof HTMLInputElement) focus.edit(next, "selectAll");
}

/** What the browser does after a key the page let pass. */
function after(at: Element, key: string, held: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }): void {
  if (held.ctrlKey || held.metaKey) {
    if (key.toLowerCase() === "a") focus.edit(at, "selectAll");
    return;
  }
  if (key === "Tab") move(at, held.shiftKey);
  else if (key === "Backspace") focus.edit(at, "delete");
  else if (key === "Delete") focus.edit(at, "forwardDelete");
  else if ((key === "Enter" && at.matches("a[href]")) || ((key === "Enter" || key === " ") && at.matches(PRESSED))) (at as HTMLElement).click();
  else if (key === "Enter" && at instanceof HTMLInputElement) at.form?.requestSubmit();
  else if (key === "Enter") focus.edit(at, "insertLineBreak");
  else if (key.length === 1 && !held.altKey) insert(at, key);
}

/** The key's place on the keyboard, which games read. */
function codeOf(key: string): string {
  if (key === " ") return "Space";
  if (key.length !== 1) return key;
  return key >= "0" && key <= "9" ? `Digit${key}` : `Key${key.toUpperCase()}`;
}

/** The old number of each key that is no letter or digit, which some pages still read (xterm.js among them). */
const NUMBERS: Record<string, number> = {
  Backspace: 8, Tab: 9, Enter: 13, Shift: 16, Control: 17, Alt: 18, Escape: 27, " ": 32,
  PageUp: 33, PageDown: 34, End: 35, Home: 36, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40,
  Delete: 46, Meta: 91,
};

/** The key's old number: a letter or digit is its capital's, a key in neither list is 0. */
function numberOf(key: string): number {
  if (key in NUMBERS) return NUMBERS[key];
  return /^[a-z0-9]$/i.test(key) ? key.toUpperCase().charCodeAt(0) : 0;
}

/** A key event as a real keyboard sends it: its place, and its old number, which the constructor cannot set. */
function keyEvent(type: "keydown" | "keyup", init: KeyboardEventInit, key: string): KeyboardEvent {
  const made = new KeyboardEvent(type, init);
  const number = numberOf(key);
  Object.defineProperty(made, "keyCode", { value: number });
  Object.defineProperty(made, "which", { value: number });
  return made;
}

function press(keys: string[]): Landed {
  const key = keys.at(-1) ?? "";
  const held = { ctrlKey: keys.includes("Control"), metaKey: keys.includes("Meta"), shiftKey: keys.includes("Shift"), altKey: keys.includes("Alt") };
  const event = { key, code: codeOf(key), bubbles: true, cancelable: true, composed: true, view: window, ...held };
  const at = focus.on();
  if (at.dispatchEvent(keyEvent("keydown", event, key))) after(at, key, held);
  const now = focus.on();
  now.dispatchEvent(keyEvent("keyup", event, key));
  return landed(now);
}

/** What the pointer does at a point. */
const POINTED = { move: hover, click: (x: number, y: number, under: Under) => click(x, y, under), double_click: twice, right_click: menu };

/** The act on this page, and what it landed on; null when there was nothing there for it. A package's page takes
 *  what is on top at a point; the desktop says what is there in the window the act names. */
export function land(act: Act, under: Under = top): Landed | null {
  if (act.kind === "scroll") return scroll(act.x, act.y, act.scroll_y, under);
  if (act.kind === "key") return press(act.keys);
  if (act.kind !== "type") return POINTED[act.kind](act.x, act.y, under);
  const at = focus.on();
  return insert(at, act.text) ? landed(at) : null;
}

/** An act the desktop sends a package's page: without the focus first, which stays the user's, and with it when the page asks. */
export type Sent = { kind: "act"; act: Act | Look; focused: boolean };

/** Text with a form of its own takes typing only with the page's focus. */
const RICH = "[contenteditable=true]";

/** A sent act landed on a package's page; "focus" when it needs that first, and nothing is done yet. */
export function receive({ act, focused }: Sent): Landed | Seen | "focus" | null {
  if (act.kind === "look") return look();
  const at = "x" in act ? top(act.x, act.y) : APART.on();
  worked = true;
  if (!focused && act.kind !== "move" && act.kind !== "scroll" && at?.closest(RICH)) return "focus";
  focus = focused ? OWN : APART;
  return land(act);
}
