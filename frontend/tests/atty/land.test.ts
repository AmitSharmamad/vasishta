// The agent's acts landed on a page: clicks, moves, scrolls, typing and keys, with or without the page's focus.
import { afterEach, expect, spyOn, test } from "bun:test";
import { land, receive, standIn, type Act } from "@/atty/land";

/** The name of what an act landed on; none when it asked for the focus or was a look. */
function nameOf(result: ReturnType<typeof receive>): string | undefined {
  return result !== null && typeof result === "object" && "name" in result ? result.name : undefined;
}

const heard: string[] = [];

/** The stand-ins for what is at a point, put back after each test. */
const pointers: { mockRestore: () => void }[] = [];

afterEach(() => {
  for (const pointer of pointers) pointer.mockRestore();
  pointers.length = 0;
  heard.length = 0;
  document.body.innerHTML = "";
});

function page(html: string) {
  document.body.innerHTML = html;
}

function byId<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

function listen(element: Element, names: string[]) {
  for (const name of names) element.addEventListener(name, () => heard.push(`${element.id}:${name}`));
}

function pointingAt(element: Element | null) {
  const pointer = spyOn(document, "elementFromPoint").mockReturnValue(element);
  pointers.push(pointer);
  return pointer;
}

function apart(act: Act) {
  return receive({ kind: "act", act, focused: false });
}

test("a click presses and releases on what is there, and says what it landed on", () => {
  page('<button id="go">Go</button>');
  const go = byId("go");
  listen(go, ["pointerdown", "mousedown", "mouseup", "click"]);
  expect(land({ kind: "click", x: 4, y: 5 }, () => go)).toEqual({ name: "Go", secret: false, x: 4, y: 5 });
  expect(heard).toEqual(["go:pointerdown", "go:mousedown", "go:mouseup", "go:click"]);
});

test("a click on nothing lands nowhere", () => {
  expect(land({ kind: "click", x: 1, y: 1 }, () => null)).toBeNull();
  expect(land({ kind: "right_click", x: 1, y: 1 }, () => null)).toBeNull();
  expect(land({ kind: "move", x: 1, y: 1 }, () => null)).toBeNull();
});

test("a press that opens something else under the pointer is no click", () => {
  page('<button id="go">Go</button><div id="menu"></div>');
  const go = byId("go");
  const menu = byId("menu");
  listen(go, ["click"]);
  listen(menu, ["mouseup"]);
  let pressed = false;
  go.addEventListener("mousedown", () => {
    pressed = true;
  });
  land({ kind: "click", x: 1, y: 1 }, () => (pressed ? menu : go));
  expect(heard).toEqual(["menu:mouseup"]);
});

test("a double click clicks twice and then says so", () => {
  page('<p id="word">word</p>');
  const word = byId("word");
  listen(word, ["click", "dblclick"]);
  land({ kind: "double_click", x: 1, y: 1 }, () => word);
  expect(heard).toEqual(["word:click", "word:click", "word:dblclick"]);
});

test("a right click asks for the page's own menu", () => {
  page('<p id="row">row</p>');
  const row = byId("row");
  listen(row, ["mousedown", "contextmenu"]);
  land({ kind: "right_click", x: 1, y: 1 }, () => row);
  expect(heard).toEqual(["row:mousedown", "row:contextmenu"]);
});

test("a move leaves what the pointer was over and enters the next", () => {
  page('<p id="one">one</p><p id="two">two</p>');
  const one = byId("one");
  const two = byId("two");
  listen(one, ["mouseover", "mouseout"]);
  listen(two, ["mouseover", "mousemove"]);
  land({ kind: "move", x: 1, y: 1 }, () => one);
  land({ kind: "move", x: 1, y: 1 }, () => two);
  expect(heard).toEqual(["one:mouseover", "one:mouseout", "two:mouseover", "two:mousemove"]);
});

test("a scroll goes to the nearest thing that scrolls, or to the page that takes the wheel", () => {
  page('<div id="list" aria-label="Results" style="overflow-y:auto"><p id="item">item</p></div><p id="still">still</p><p id="wheel" aria-label="wheel">wheel</p>');
  const item = byId("item");
  expect(land({ kind: "scroll", x: 1, y: 2, scroll_y: 40 }, () => item)?.name).toBe("Results");
  expect(byId("list").scrollTop).toBe(40);
  const wheel = byId("wheel");
  wheel.addEventListener("wheel", (event) => event.preventDefault());
  expect(land({ kind: "scroll", x: 1, y: 2, scroll_y: 40 }, () => wheel)).toEqual({ name: "wheel", secret: false, x: 1, y: 2 });
});

test("without the page's focus, typing goes where the agent last clicked", () => {
  page('<label id="label">Name <input id="name"></label>');
  const field = byId<HTMLInputElement>("name");
  listen(field, ["focus", "input"]);
  const found = pointingAt(byId("label"));
  expect(nameOf(apart({ kind: "click", x: 1, y: 1 }))).toBe("Name");
  found.mockRestore();
  expect(nameOf(apart({ kind: "type", text: "Amit" }))).toBe("Name");
  expect(field.value).toBe("Amit");
  expect(heard).toEqual(["name:focus", "name:input"]);
});

test("keys edit the field: backspace, delete, select all and a letter", () => {
  page('<input id="name" value="tea">');
  const field = byId<HTMLInputElement>("name");
  const found = pointingAt(field);
  apart({ kind: "click", x: 1, y: 1 });
  found.mockRestore();
  field.setSelectionRange(3, 3);
  apart({ kind: "key", keys: ["Backspace"] });
  expect(field.value).toBe("te");
  field.setSelectionRange(0, 0);
  apart({ kind: "key", keys: ["Delete"] });
  expect(field.value).toBe("e");
  apart({ kind: "key", keys: ["Control", "a"] });
  apart({ kind: "key", keys: ["x"] });
  expect(field.value).toBe("x");
  apart({ kind: "key", keys: ["Alt", "y"] });
  expect(field.value).toBe("x");
});

test("a field keeps to its longest length and a read-only one takes nothing", () => {
  page('<input id="short" maxlength="3"><input id="locked" readonly>');
  const short = byId<HTMLInputElement>("short");
  const found = pointingAt(short);
  apart({ kind: "click", x: 1, y: 1 });
  apart({ kind: "type", text: "abcdef" });
  expect(short.value).toBe("abc");
  found.mockReturnValue(byId("locked"));
  apart({ kind: "click", x: 1, y: 1 });
  expect(apart({ kind: "type", text: "no" })).toBeNull();
});

test("a whole value, such as a date, is set at once", () => {
  page('<input id="day" type="date">');
  const day = byId<HTMLInputElement>("day");
  listen(day, ["input", "change"]);
  pointingAt(day);
  apart({ kind: "click", x: 1, y: 1 });
  apart({ kind: "type", text: "2026-12-19" });
  expect(day.value).toBe("2026-12-19");
  expect(heard).toEqual(["day:input", "day:change"]);
});

test("tab moves to the next field and selects it, shift tab goes back", () => {
  page('<input id="one" value="a"><input id="two" value="bc">');
  const one = byId<HTMLInputElement>("one");
  const two = byId<HTMLInputElement>("two");
  const found = pointingAt(one);
  apart({ kind: "click", x: 1, y: 1 });
  found.mockRestore();
  expect(nameOf(apart({ kind: "key", keys: ["Tab"] }))).toBe("");
  apart({ kind: "type", text: "z" });
  expect(two.value).toBe("z");
  apart({ kind: "key", keys: ["Shift", "Tab"] });
  apart({ kind: "type", text: "y" });
  expect(one.value).toBe("y");
});

test("enter presses a button, sends a form and breaks a line in a text area", () => {
  page('<form id="form"><input id="field"><button id="send" type="button">Send</button></form><textarea id="notes"></textarea>');
  const form = byId<HTMLFormElement>("form");
  let sent = 0;
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    sent += 1;
  });
  listen(byId("send"), ["click"]);
  const found = pointingAt(byId("field"));
  apart({ kind: "click", x: 1, y: 1 });
  apart({ kind: "key", keys: ["Enter"] });
  expect(sent).toBe(1);
  found.mockReturnValue(byId("send"));
  apart({ kind: "click", x: 1, y: 1 });
  heard.length = 0;
  apart({ kind: "key", keys: [" "] });
  expect(heard).toEqual(["send:click"]);
  found.mockReturnValue(byId("notes"));
  apart({ kind: "click", x: 1, y: 1 });
  apart({ kind: "type", text: "a" });
  apart({ kind: "key", keys: ["Enter"] });
  expect(byId<HTMLTextAreaElement>("notes").value).toBe("a\n");
});

test("a key the page keeps for itself does nothing more, and its code is its place on the keyboard", () => {
  page('<input id="field">');
  const field = byId<HTMLInputElement>("field");
  const codes: string[] = [];
  field.addEventListener("keydown", (event) => {
    codes.push(event.code);
    event.preventDefault();
  });
  pointingAt(field);
  apart({ kind: "click", x: 1, y: 1 });
  apart({ kind: "key", keys: ["q"] });
  apart({ kind: "key", keys: ["7"] });
  apart({ kind: "key", keys: [" "] });
  apart({ kind: "key", keys: ["Escape"] });
  expect(field.value).toBe("");
  expect(codes).toEqual(["KeyQ", "Digit7", "Space", "Escape"]);
});

test("a key carries its old number too, which a terminal reads to run what was typed", () => {
  page('<textarea id="terminal"></textarea>');
  const terminal = byId<HTMLTextAreaElement>("terminal");
  const numbers: number[] = [];
  terminal.addEventListener("keydown", (event) => {
    numbers.push(event.keyCode, event.which);
    event.preventDefault();
  });
  pointingAt(terminal);
  apart({ kind: "click", x: 1, y: 1 });
  apart({ kind: "key", keys: ["Enter"] });
  apart({ kind: "key", keys: ["a"] });
  apart({ kind: "key", keys: ["Escape"] });
  apart({ kind: "key", keys: ["F13"] });
  expect(numbers).toEqual([13, 13, 65, 65, 27, 27, 0, 0]);
  expect(terminal.value).toBe("");
});

test("a password says it is secret", () => {
  page('<input id="secret" type="password" aria-label="Password">');
  pointingAt(byId("secret"));
  expect(apart({ kind: "click", x: 1, y: 1 })).toMatchObject({ name: "Password", secret: true });
});

test("rich text without the page's focus asks for it first", () => {
  page('<div id="rich" contenteditable="true">text</div>');
  pointingAt(byId("rich"));
  expect(apart({ kind: "click", x: 1, y: 1 })).toBe("focus");
});

test("a look answers what the page shows", () => {
  page("<p>Hello</p>");
  expect(receive({ kind: "act", act: { kind: "look" }, focused: false })).toEqual({ text: "Hello", controls: [] });
});

test("with the page's focus, typing is the browser's own edit", () => {
  page('<input id="field">');
  const field = byId<HTMLInputElement>("field");
  const edits: string[] = [];
  Object.defineProperty(document, "execCommand", {
    configurable: true,
    value: (how: string, _: boolean, text: string) => {
      edits.push(`${how}:${text}`);
      return true;
    },
  });
  pointingAt(field);
  receive({ kind: "act", act: { kind: "click", x: 1, y: 1 }, focused: true });
  expect(document.activeElement).toBe(field);
  receive({ kind: "act", act: { kind: "type", text: "hi" }, focused: true });
  Reflect.deleteProperty(document, "execCommand");
  expect(edits).toEqual(["insertText:hi"]);
});

test("a stand-in focus keeps the agent's place while the user's focus is elsewhere", () => {
  const { focus, blur } = HTMLElement.prototype;
  page('<input id="field"><p id="plain">plain</p>');
  const field = byId<HTMLInputElement>("field");
  const found = pointingAt(field);
  apart({ kind: "click", x: 1, y: 1 });
  found.mockRestore();
  standIn();
  using away = spyOn(document, "hasFocus").mockReturnValue(false);
  field.blur();
  expect(document.activeElement).not.toBe(field);
  field.focus();
  expect(document.activeElement).toBe(field);
  away.mockReturnValue(true);
  byId("plain").blur();
  HTMLElement.prototype.focus = focus;
  HTMLElement.prototype.blur = blur;
  Reflect.deleteProperty(document, "activeElement");
  away.mockRestore();
});
