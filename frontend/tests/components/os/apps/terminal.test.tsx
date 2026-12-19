// Terminal draws a sandbox shell with xterm over a WebSocket: bytes in and out, its size sent, and a right click to copy, paste, select and clear.
import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TerminalApp } from "@/components/os/apps/terminal";

/** A stand-in for the shell's socket: it records what is sent, and the test plays the server. */
class Socket {
  static OPEN = 1;
  static made: Socket[] = [];
  readyState = 1;
  binaryType = "";
  sent: unknown[] = [];
  closed = false;
  onmessage: ((event: { data: ArrayBuffer }) => void) | null = null;
  onclose: (() => void) | null = null;
  constructor(public url: string) {
    Socket.made.push(this);
  }
  send(data: unknown) {
    this.sent.push(data);
  }
  close() {
    this.closed = true;
  }
}

const realSocket = globalThis.WebSocket;
const realObserver = globalThis.ResizeObserver;
let clipboard: string;
let restoreClipboard: () => void;

beforeEach(() => {
  Socket.made = [];
  globalThis.WebSocket = Socket as unknown as typeof WebSocket;
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  clipboard = "";
  const write = spyOn(navigator.clipboard, "writeText").mockImplementation(async (text: string) => {
    clipboard = text;
  });
  const read = spyOn(navigator.clipboard, "readText").mockImplementation(async () => "ls\r");
  restoreClipboard = () => {
    write.mockRestore();
    read.mockRestore();
  };
});

afterEach(() => {
  globalThis.WebSocket = realSocket;
  globalThis.ResizeObserver = realObserver;
  restoreClipboard();
});

async function opened(): Promise<{ socket: Socket; unmount: () => void }> {
  const { unmount } = render(<TerminalApp />);
  await waitFor(() => expect(Socket.made.length).toBe(1), { timeout: 3000 });
  return { socket: Socket.made[0]!, unmount };
}

async function choose(item: string) {
  await act(async () => {
    fireEvent.contextMenu(screen.getByRole("log", { name: "Terminal" }));
  });
  await act(async () => {
    fireEvent.click(screen.getByRole("menuitem", { name: item }));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/** What the server sent, written to the terminal, as the terminal holds it once drawn. */
async function serverSays(socket: Socket, text: string) {
  await act(async () => {
    socket.onmessage?.({ data: new TextEncoder().encode(text).buffer as ArrayBuffer });
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

test("the shell's socket opens on this host with the terminal's size", async () => {
  const { socket } = await opened();
  expect(socket.url).toBe("ws://localhost:3000/api/agent/terminal?rows=24&cols=80");
  expect(socket.binaryType).toBe("arraybuffer");
});

test("Paste types the clipboard into the shell as bytes", async () => {
  const { socket } = await opened();
  await choose("Paste");
  const typed = socket.sent.map((data) => new TextDecoder().decode(data as Uint8Array)).join("");
  expect(typed).toBe("ls\r");
});

test("Copy with nothing selected copies all the output", async () => {
  const { socket } = await opened();
  await serverSays(socket, "hello\r\nworld");
  await choose("Copy");
  await waitFor(() => expect(clipboard).toBe("hello\nworld"));
});

test("Select all then Copy copies the selection", async () => {
  const { socket } = await opened();
  await serverSays(socket, "first line");
  await choose("Select all");
  await choose("Copy");
  await waitFor(() => expect(clipboard.startsWith("first line\n")).toBe(true));
});

test("Clear leaves only the line the cursor is on", async () => {
  const { socket } = await opened();
  await serverSays(socket, "one\r\ntwo\r\n$ ");
  await choose("Clear");
  await choose("Copy");
  await waitFor(() => expect(clipboard).toBe("$"));
});

test("the shell ending says so, and closing the window closes the socket", async () => {
  const { socket, unmount } = await opened();
  await act(async () => {
    socket.onclose?.();
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
  await choose("Copy");
  await waitFor(() => expect(clipboard).toBe("\n[the shell ended; reload the window for a new one]"));
  expect(socket.closed).toBe(false);
  unmount();
  expect(socket.closed).toBe(true);
});
