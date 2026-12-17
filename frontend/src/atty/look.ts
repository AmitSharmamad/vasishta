// A page, or one window of the desktop, as words: what it says, and each thing on it that can be
// clicked or typed into, with its name, what it holds and the point to click it at.
// Each of the desktop's windows is read with it, and every package's page, through land.ts.
// Only what could be reached with that window in front is told: what is scrolled out of view is left out.

export type Control = { role: string; name: string; value: string | null; x: number; y: number };
export type Seen = { text: string; controls: Control[] };
/** What is at a point of the page: what an act there lands on. */
export type Under = (x: number, y: number) => Element | null;

/** What is on top there, as a person's click finds it. */
export const top: Under = (x, y) => document.elementFromPoint(x, y);

export const FOCUSABLE = "a[href],button,input,select,textarea,summary,[tabindex],[contenteditable=true]";
/** What its own text names. */
const NAMED = "a,button,summary,label,[role=button],[role=option],[role=tab],[role^=menuitem],[role=checkbox],[role=switch]";
/** What is worked with the pointer or the keyboard; a thing that only shows the hand is found by its cursor. */
const WORKED = "a[href],button,input,select,textarea,summary,[contenteditable=true],[tabindex='0'],[role=button],[role=option],[role=tab],[role^=menuitem],[role=checkbox],[role=switch],[role=radio],[role=combobox],[role=slider]";
const TICKED = new Set(["checkbox", "radio"]);
const PRESSED = new Set(["button", "submit", "reset", "image", "file"]);
/** Enough of a name to know the thing by: an event says its title, its day and its hours. */
const NAME_CHARS = 80;
/** Enough of a window's words to work in it: about a thousand tokens on every act. */
const TEXT_CHARS = 4000;

const lines = (text: string) => text.split("\n").map((one) => one.trim()).filter(Boolean);
const line = (text: string) => lines(text).join(" ").slice(0, NAME_CHARS);

function labelled(on: Element): string {
  const by = document.getElementById(on.getAttribute("aria-labelledby") ?? "")?.textContent;
  const label = on instanceof HTMLInputElement || on instanceof HTMLTextAreaElement || on instanceof HTMLSelectElement ? on.labels?.[0]?.textContent : null;
  const text = on.matches(NAMED) ? on.textContent : null;
  return line(on.getAttribute("aria-label") || by || label || on.getAttribute("placeholder") || on.getAttribute("title") || text || "");
}

/** The name of the thing at a place, as a screen reader says it. */
export const nameOf = (at: Element) => labelled(at.closest(`${NAMED},${FOCUSABLE},[aria-label]`) ?? at);

function roleOf(at: Element): string {
  const role = at.getAttribute("role");
  if (role) return role;
  if (at instanceof HTMLInputElement) return TICKED.has(at.type) ? at.type : PRESSED.has(at.type) ? "button" : "textbox";
  if (at instanceof HTMLAnchorElement) return "link";
  if (at instanceof HTMLSelectElement) return "combobox";
  if (at instanceof HTMLTextAreaElement || at.matches("[contenteditable=true]")) return "textbox";
  return at.matches("button,summary") ? "button" : "item";
}

/** What a thing holds: a field its text, a box whether it is ticked, a tab whether it is the one open; a password never. */
function valueOf(at: HTMLElement): string | null {
  const checked = at instanceof HTMLInputElement && TICKED.has(at.type) ? String(at.checked) : at.getAttribute("aria-checked");
  if (checked) return checked === "true" ? "checked" : "not checked";
  if (at instanceof HTMLInputElement) return at.type === "password" || PRESSED.has(at.type) ? null : at.value;
  if (at instanceof HTMLSelectElement) return at.selectedOptions[0]?.text ?? "";
  if (at instanceof HTMLTextAreaElement) return at.value;
  if (at.matches("[contenteditable=true]")) return at.innerText;
  if (at.getAttribute("role") === "combobox") return line(at.innerText);
  return at.getAttribute("aria-selected") === "true" || at.matches("[aria-current]:not([aria-current=false])") ? "selected" : null;
}

const hand = (at: Element | null) => at !== null && getComputedStyle(at).cursor === "pointer";

/** The thing as a control; none when it cannot be reached at the middle of what shows of it. */
function control(at: HTMLElement, under: Under): Control | null {
  const box = at.getBoundingClientRect();
  const x = Math.round((Math.max(box.left, 0) + Math.min(box.right, innerWidth)) / 2);
  const y = Math.round((Math.max(box.top, 0) + Math.min(box.bottom, innerHeight)) / 2);
  const hit = under(x, y);
  if (!hit || !box.width || !box.height || !(at.contains(hit) || hit.contains(at)) || at.matches(":disabled,[aria-disabled=true]")) return null;
  // Something that holds the thing is hit in its place when the thing is scrolled out of view.
  if (!at.contains(hit) && !at.matches("input,textarea")) return null;
  return { role: roleOf(at), name: labelled(at) || line(at.innerText ?? ""), value: valueOf(at), x, y };
}

/** The whole page, or one part of it. */
export function look(at: HTMLElement = document.body, under: Under = top): Seen {
  const worked = [...at.querySelectorAll<HTMLElement>("*")].filter((one) => one.matches(WORKED) || (one instanceof HTMLElement && hand(one) && !hand(one.parentElement)));
  return {
    text: lines(at.innerText).join("\n").slice(0, TEXT_CHARS),
    controls: worked.map((one) => control(one, under)).filter((one) => one !== null && (one.name !== "" || one.role === "textbox")) as Control[],
  };
}
