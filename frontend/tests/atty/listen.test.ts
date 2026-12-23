// The desktop's socket to the agent's server: acts come down one at a time, the screen and the window list go up.
import { serveGather } from "@/atty/gather";
import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { renderHook } from "@testing-library/react";
import { useActs } from "@/atty/listen";
import { report, serve, type Hands } from "@/atty/windows";

type Sent = Record<string, unknown>;

class FakeSocket {
  static OPEN = 1;
  static made: FakeSocket[] = [];
  readyState = 1;
  sent: Sent[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;

  constructor(readonly url: string) {
    FakeSocket.made.push(this);
  }

  send(body: string) {
    this.sent.push(JSON.parse(body) as Sent);
  }

  close(code = 1000) {
    this.readyState = 3;
    this.onclose?.({ code });
  }

  ask(body: object) {
    this.onmessage?.({ data: JSON.stringify(body) });
  }

  screens(): Sent[] {
    return this.sent.filter((one) => one.kind === "screen");
  }
}

const realSocket = globalThis.WebSocket;
const later = globalThis.setTimeout;

beforeEach(() => {
  FakeSocket.made = [];
  globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket;
  // Every wait the desktop makes for a window to fly or settle is over at once here.
  spyOn(globalThis, "setTimeout").mockImplementation(((run: () => void) => later(run, 0)) as typeof setTimeout);
  Object.defineProperty(document, "elementsFromPoint", { configurable: true, value: () => [document.getElementById("save")] });
});

afterEach(() => {
  (globalThis.setTimeout as unknown as { mockRestore: () => void }).mockRestore();
  globalThis.WebSocket = realSocket;
  Reflect.deleteProperty(document, "elementsFromPoint");
  Reflect.deleteProperty(window, "vasishta");
  serve(null);
  report([]);
  document.body.innerHTML = "";
});

function desktop(attributes = "") {
  document.body.innerHTML = `
    <div data-os-workspace>
      <div id="notes" data-os-window data-window-key="aaaaaaaaaaaa" aria-label="Notes" ${attributes}>
        <p>List</p><button id="save">Save</button>
      </div>
    </div>`;
  document.getElementById("save")!.getBoundingClientRect = () => new DOMRect(10, 10, 40, 20);
}

/** Waits, on the real clock, until the socket has sent this many screens. */
async function screensSent(socket: FakeSocket, count: number) {
  for (let tries = 0; tries < 200 && socket.screens().length < count; tries += 1) {
    await new Promise((resolve) => later(resolve, 5));
  }
  expect(socket.screens()).toHaveLength(count);
}

function connected() {
  const hook = renderHook(() => useActs());
  const socket = FakeSocket.made[0]!;
  socket.onopen?.();
  return { hook, socket };
}

function hands(overrides: Partial<Hands> = {}): Hands & { moves: string[] } {
  const moves: string[] = [];
  return {
    moves,
    open: (opening) => {
      moves.push(`open ${opening.id}`);
      return null;
    },
    close: (id) => moves.push(`close ${id}`),
    raise: (id) => {
      moves.push(`raise ${id}`);
      return "bbbbbbbbbbbb";
    },
    glance: (id) => moves.push(`glance ${id}`),
    ...overrides,
  };
}

test("the socket opens on the desktop's address and sends the window list, then each change", () => {
  const { hook, socket } = connected();
  expect(socket.url).toBe("ws://localhost:3000/api/agent/desktop");
  report([{ id: "aaaaaaaaaaaa", app: "notes", shows: null, title: "Notes", state: "front", opened_by: "user" }]);
  expect(socket.sent.map((one) => (one.windows as unknown[]).length)).toEqual([0, 1]);
  hook.unmount();
  expect(socket.readyState).toBe(3);
});

test("a click in a window that is not open answers with the screen in front", async () => {
  const { hook, socket } = connected();
  socket.ask({ id: "1", tool: "mouse", call: { window: "cccccccccccc", action: "click", x: 1, y: 1 } });
  await screensSent(socket, 1);
  expect(socket.screens()[0]).toEqual({
    kind: "screen",
    act: "1",
    screen: { landed: null, window: null, id: null, taken: false, text: "", controls: [] },
  });
  hook.unmount();
});

test("a click in an open window answers with what it landed on and the window after", async () => {
  desktop();
  const { hook, socket } = connected();
  socket.ask({ id: "2", tool: "mouse", call: { window: "aaaaaaaaaaaa", action: "click", x: 30, y: 20 } });
  socket.ask({ id: "3", tool: "mouse", call: { window: "aaaaaaaaaaaa", action: "scroll", x: 30, y: 20, scroll_y: 5 } });
  socket.ask({ id: "4", tool: "keyboard", call: { window: "aaaaaaaaaaaa", text: "s", keys: ["Control"] } });
  socket.ask({ id: "5", tool: "keyboard", call: { window: "aaaaaaaaaaaa", text: "hi", keys: [] } });
  await screensSent(socket, 4);
  const first = socket.screens()[0]!.screen as Sent;
  expect(first.landed).toBe("Save");
  expect(first.window).toBe("Notes");
  expect(socket.screens().map((one) => one.act)).toEqual(["2", "3", "4", "5"]);
  hook.unmount();
});

test("a window in the agent's pane is brought over its others for the act", async () => {
  desktop("data-docked");
  const desk = hands();
  serve(desk);
  const { hook, socket } = connected();
  socket.ask({ id: "1", tool: "mouse", call: { window: "aaaaaaaaaaaa", action: "move", x: 30, y: 20 } });
  await screensSent(socket, 1);
  expect(desk.moves).toEqual(["raise aaaaaaaaaaaa", "raise bbbbbbbbbbbb"]);
  hook.unmount();
});

test("seeing a window reads it, with no picture in a plain browser", async () => {
  desktop();
  const { hook, socket } = connected();
  socket.ask({ id: "1", tool: "see", call: { window: "aaaaaaaaaaaa", image: false } });
  socket.ask({ id: "2", tool: "see", call: { window: "aaaaaaaaaaaa", image: true } });
  socket.ask({ id: "3", tool: "see", call: { window: "cccccccccccc", image: false } });
  await screensSent(socket, 3);
  const [plain, asked, missing] = socket.screens();
  expect((plain!.screen as Sent).text).toBe("ListSave");
  expect(plain!.picture).toBeUndefined();
  expect(asked!.picture).toBeNull();
  expect((missing!.screen as Sent).window).toBeNull();
  hook.unmount();
});

test("a picture brings the window to the front and puts the one before back", async () => {
  desktop();
  Object.defineProperty(window, "vasishta", { configurable: true, value: { picture: async () => "png" } });
  const desk = hands();
  serve(desk);
  const { hook, socket } = connected();
  socket.ask({ id: "1", tool: "see", call: { window: "aaaaaaaaaaaa", image: true } });
  await screensSent(socket, 1);
  expect(socket.screens()[0]!.picture).toBe("png");
  expect(desk.moves).toEqual(["raise aaaaaaaaaaaa", "raise bbbbbbbbbbbb"]);
  hook.unmount();
});

test("a picture of a window in a workspace behind shows that workspace for a moment", async () => {
  document.body.innerHTML = '<div data-os-behind><div data-os-window data-window-key="aaaaaaaaaaaa"></div></div>';
  Object.defineProperty(window, "vasishta", { configurable: true, value: { picture: async () => "png" } });
  const desk = hands();
  serve(desk);
  const { hook, socket } = connected();
  socket.ask({ id: "1", tool: "see", call: { window: "aaaaaaaaaaaa", image: true } });
  await screensSent(socket, 1);
  expect(desk.moves).toEqual(["raise aaaaaaaaaaaa", "glance aaaaaaaaaaaa", "glance null"]);
  hook.unmount();
});

test("opening sends the new window list before its screen, and nothing opened answers with no id", async () => {
  desktop();
  const desk = hands({ open: (opening) => (opening.id === "x" ? "aaaaaaaaaaaa" : null) });
  serve(desk);
  const { hook, socket } = connected();
  socket.ask({ id: "1", tool: "open", call: { kind: "memory", id: "x", chat: null, by: null } });
  socket.ask({ id: "2", tool: "open", call: { kind: "memory", id: "y", chat: null, by: null } });
  await screensSent(socket, 2);
  expect(socket.sent.map((one) => one.kind)).toEqual(["windows", "windows", "screen", "screen"]);
  expect((socket.screens()[0]!.screen as Sent).window).toBe("Notes");
  expect((socket.screens()[1]!.screen as Sent).id).toBeNull();
  hook.unmount();
});

test("closing closes the window unless the user took it over", async () => {
  desktop("data-window-taken");
  const desk = hands();
  serve(desk);
  const { hook, socket } = connected();
  socket.ask({ id: "1", tool: "close", call: { window: "aaaaaaaaaaaa" } });
  socket.ask({ id: "2", tool: "close", call: { window: "cccccccccccc" } });
  await screensSent(socket, 2);
  expect(desk.moves).toEqual(["close cccccccccccc"]);
  hook.unmount();
});

test("an act that fails still answers with the screen", async () => {
  serve(
    hands({
      open: () => {
        throw new Error("broken");
      },
    }),
  );
  const { hook, socket } = connected();
  socket.ask({ id: "1", tool: "open", call: { kind: "memory", id: "x", chat: null, by: null } });
  await screensSent(socket, 1);
  expect((socket.screens()[0]!.screen as Sent).landed).toBeNull();
  hook.unmount();
});

test("a server that went is connected to again", async () => {
  const { hook, socket } = connected();
  socket.close(1006);
  await new Promise((resolve) => later(resolve, 10));
  expect(FakeSocket.made).toHaveLength(2);
  hook.unmount();
});

test("a page let go for another stays off until the user comes back to it", async () => {
  const { hook, socket } = connected();
  using away = spyOn(document, "hasFocus").mockReturnValue(false);
  socket.close(4009);
  await new Promise((resolve) => later(resolve, 10));
  expect(FakeSocket.made).toHaveLength(1);
  away.mockReturnValue(true);
  window.dispatchEvent(new Event("focus"));
  expect(FakeSocket.made).toHaveLength(2);
  hook.unmount();
});

test("a gather answers the names the scene found, and nothing landed where no scene is", async () => {
  serveGather(() => ["Close September", "Notes"]);
  const { hook, socket } = connected();
  socket.ask({ id: "1", tool: "gather", call: { pointers: ["chat#c1", "window#aaaaaaaaaaaa"] } });
  await screensSent(socket, 1);
  serveGather(null);
  socket.ask({ id: "2", tool: "gather", call: { pointers: ["chat#c1"] } });
  await screensSent(socket, 2);
  const answers = socket.screens().map((one) => one.screen as Sent);
  expect(answers.map(({ landed, text }) => [landed, text])).toEqual([["", "Close September\nNotes"], [null, ""]]);
  hook.unmount();
});
