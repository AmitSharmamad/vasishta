// The agent's acts in one window of the desktop: landed there, the window read back after, and the user's focus kept.
import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { act, borrow, finish, keepFocus, picture, screen, seen, windowOf } from "@/atty/act";

const later = globalThis.setTimeout;

beforeEach(() => {
  // The window is read again until it settles; here each wait is over at once.
  spyOn(globalThis, "setTimeout").mockImplementation(((run: () => void) => later(run, 0)) as typeof setTimeout);
  Object.defineProperty(document, "elementsFromPoint", { configurable: true, value: () => [document.getElementById("save")] });
});

afterEach(() => {
  (globalThis.setTimeout as unknown as { mockRestore: () => void }).mockRestore();
  Reflect.deleteProperty(document, "elementsFromPoint");
  Reflect.deleteProperty(window, "vasishta");
  document.body.innerHTML = "";
});

function desktop(attributes = "") {
  document.body.innerHTML = `
    <input id="mine">
    <div data-os-workspace>
      <div id="notes" data-os-window data-window-key="aaaaaaaaaaaa" aria-label="Notes" ${attributes}>
        <p>Shopping list</p><button id="save">Save</button><input id="title" aria-label="Title">
      </div>
    </div>`;
  const save = document.getElementById("save")!;
  save.getBoundingClientRect = () => new DOMRect(10, 10, 40, 20);
  return document.getElementById("notes")!;
}

test("a click lands in the window and the window is read back after it", async () => {
  const notes = desktop();
  const clicks: number[] = [];
  document.getElementById("save")!.addEventListener("click", () => clicks.push(1));
  const { landed, left } = await act(notes, { kind: "click", x: 30, y: 20 });
  expect(clicks).toEqual([1]);
  expect(landed).toEqual({ name: "Save", secret: false, x: 30, y: 20 });
  expect(left).toEqual({
    window: "Notes",
    id: "aaaaaaaaaaaa",
    taken: false,
    text: "Shopping listSave",
    controls: [{ role: "button", name: "Save", value: null, x: 30, y: 20 }],
  });
});

test("a window the user took over takes no act", async () => {
  const notes = desktop("data-window-taken");
  const { landed, left } = await act(notes, { kind: "click", x: 30, y: 20 });
  expect(landed).toBeNull();
  expect(left.taken).toBe(true);
});

test("keys with no click in the window before have nowhere to go", async () => {
  const notes = desktop();
  const { landed } = await act(notes, { kind: "key", keys: ["Enter"] });
  expect(landed).toBeNull();
});

test("a move only looks: the user's focus stays where it was", async () => {
  const notes = desktop();
  const mine = document.getElementById("mine")!;
  mine.focus();
  const { landed } = await act(notes, { kind: "move", x: 30, y: 20 });
  expect(landed?.name).toBe("Save");
  expect(document.activeElement).toBe(mine);
});

test("the screen is the window in front, or nothing when none is", async () => {
  desktop();
  expect(await screen()).toEqual({ window: null, id: null, taken: false, text: "", controls: [] });
  desktop("data-focused");
  expect((await screen()).window).toBe("Notes");
});

test("a window is found by its id", () => {
  const notes = desktop();
  expect(windowOf("aaaaaaaaaaaa")).toBe(notes);
  expect(windowOf("bbbbbbbbbbbb")).toBeNull();
});

test("a window that keeps changing is read a few times and then told as it is", async () => {
  const notes = desktop();
  let n = 0;
  const words = notes.querySelector("p")!;
  spyOn(notes, "querySelectorAll").mockImplementation(((selector: string) => {
    n += 1;
    words.textContent = `tick ${n}`;
    return Element.prototype.querySelectorAll.call(notes, selector);
  }) as typeof notes.querySelectorAll);
  const result = await seen(notes);
  expect(result.text.startsWith("tick")).toBe(true);
  expect(n).toBeGreaterThan(8);
});

test("a picture needs the desktop app, which is asked for the window's box", async () => {
  const notes = desktop();
  notes.getBoundingClientRect = () => new DOMRect(1.4, 2.6, 300, 200);
  expect(await picture(notes)).toBeNull();
  const asked: unknown[] = [];
  Object.defineProperty(window, "vasishta", {
    configurable: true,
    value: {
      picture: async (box: unknown) => {
        asked.push(box);
        return "png";
      },
    },
  });
  expect(await picture(notes)).toBe("png");
  expect(asked).toEqual([{ x: 1, y: 3, width: 300, height: 200 }]);
});

test("focus a window of the agent's takes is given back to the user", async () => {
  desktop();
  const gone = new AbortController();
  keepFocus(gone.signal);
  const mine = document.getElementById("mine")!;
  const title = document.getElementById("title")!;
  mine.focus();
  borrow((one) => document.getElementById("notes")!.contains(one));
  title.focus();
  await Promise.resolve();
  expect(document.activeElement).toBe(mine);
  finish();
  title.focus();
  await Promise.resolve();
  expect(document.activeElement).toBe(title);
  gone.abort();
});

test("a window behind that takes the focus by itself gives it back", async () => {
  document.body.innerHTML = '<input id="mine"><div data-os-behind><input id="behind"></div>';
  const gone = new AbortController();
  keepFocus(gone.signal);
  const mine = document.getElementById("mine")!;
  mine.focus();
  document.getElementById("behind")!.focus();
  await Promise.resolve();
  expect(document.activeElement).toBe(mine);
  gone.abort();
});
