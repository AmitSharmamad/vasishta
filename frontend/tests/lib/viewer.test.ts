// The app-wide file viewer: what is open, the agent's playback commands, the stage's shelf of tabs and the panel's width.
import { afterEach, expect, test } from "bun:test";
import { act, renderHook } from "@testing-library/react";
import type { Attachment, MediaCommand } from "@/lib/chat-stream";
import {
  applyCommand,
  applyVersion,
  DEFAULT_PANEL_WIDTH,
  leaveFor,
  openId,
  setMini,
  setPanelWidth,
  shelve,
  showElement,
  showFile,
  unshelve,
  usePanelWidth,
  useShelf,
  useViewer,
} from "@/lib/viewer";

afterEach(() => {
  showFile("", null);
  setPanelWidth(DEFAULT_PANEL_WIDTH);
});

function file(staged_file: string, name: string, content_type = ""): Attachment {
  return { staged_file, name, content_type, bytes: 10 };
}

function command(action: MediaCommand["action"], staged_file = "files/song.mp3"): MediaCommand {
  return { tool: "audio", action, at: null, staged_file, name: "song.mp3", content_type: "audio/mpeg", bytes: 5 };
}

test("opening a file shows it full size, viewed by its own type, and shelves it", () => {
  const { result } = renderHook(() => ({ viewer: useViewer(), shelf: useShelf("open") }));
  act(() => showFile("open", file("files/a.csv", "a.csv")));
  expect(result.current.viewer).toMatchObject({ session: "open", mini: false, view: "Spreadsheet", command: null, generation: 1 });
  expect(result.current.shelf.map((one) => [one.id, one.label, one.view])).toEqual([["files/a.csv", "a.csv", "Spreadsheet"]]);
  expect(openId(result.current.viewer)).toBe("files/a.csv");
  expect(openId(null)).toBeNull();
});

test("an answer's file opens with its own view and label", () => {
  const { result } = renderHook(() => useViewer());
  act(() => showFile("named", file("files/r.bin", "r.bin"), { view: "TextFile", label: "Report" }));
  expect(result.current).toMatchObject({ view: "TextFile", label: "Report" });
});

test("an element opens by its id, and opening it again reloads it", () => {
  const { result } = renderHook(() => ({ viewer: useViewer(), shelf: useShelf("element") }));
  const embed = { type: "Embed", props: { src: "/doc" } };
  act(() => showElement("element", embed, { id: "doc-1" }));
  const first = result.current.viewer!.generation;
  act(() => showElement("element", embed, { id: "doc-1", label: "Doc" }));
  expect(result.current.viewer!.generation).toBe(first + 1);
  expect(openId(result.current.viewer)).toBe("doc-1");
  expect(result.current.shelf.map((one) => one.label)).toEqual(["Doc"]);
});

test("the same thing shelved twice is one tab", () => {
  const { result } = renderHook(() => useShelf("twice"));
  const item = { id: "x", session: "twice", label: "X", view: "Image", file: null, element: null };
  act(() => shelve(item));
  act(() => shelve(item));
  expect(result.current).toHaveLength(1);
});

test("a tab taken off while showing hands the stage to its neighbour, the last one closes it", () => {
  const { result } = renderHook(() => ({ viewer: useViewer(), shelf: useShelf("tabs") }));
  act(() => showFile("tabs", file("files/a.png", "a.png")));
  act(() => showElement("tabs", { type: "Embed", props: {} }, { id: "e" }));
  act(() => unshelve("tabs", "nothing"));
  act(() => unshelve("tabs", "e"));
  expect(openId(result.current.viewer)).toBe("files/a.png");
  act(() => showElement("tabs", { type: "Embed", props: {} }, { id: "e" }));
  act(() => unshelve("tabs", "files/a.png"));
  expect(openId(result.current.viewer)).toBe("e");
  act(() => unshelve("tabs", "e"));
  expect(result.current.viewer).toBeNull();
  expect(result.current.shelf).toEqual([]);
});

test("play opens the named file, pause reaches only the one open", () => {
  const { result } = renderHook(() => useViewer());
  act(() => applyCommand("music", command("pause")));
  expect(result.current).toBeNull();
  act(() => applyCommand("music", { ...command("play"), duplex: true }));
  expect(result.current).toMatchObject({ view: "Audio", file: { staged_file: "files/song.mp3", duplex: true } });
  act(() => applyCommand("music", command("pause")));
  expect(result.current?.command?.action).toBe("pause");
  act(() => applyCommand("music", { ...command("seek", "files/clip.mp4"), tool: "video" }));
  expect(result.current?.view).toBe("Video");
});

test("a rewritten file swaps in where the old one shows, or opens when nothing does", () => {
  const { result } = renderHook(() => useViewer());
  const version = { staged_file: "files/b.txt", version_of: "files/a.txt", name: "b.txt", content_type: "text/plain", bytes: 3 };
  act(() => applyVersion("v", version));
  expect(result.current?.file?.staged_file).toBe("files/b.txt");
  act(() => showFile("v", file("files/a.txt", "notes.txt")));
  act(() => applyVersion("v", version));
  expect(result.current?.file).toEqual({ staged_file: "files/b.txt", name: "notes.txt", content_type: "text/plain", bytes: 3 });
  act(() => applyVersion("v", { ...version, version_of: "files/other.txt", staged_file: "files/c.txt" }));
  expect(result.current?.file?.staged_file).toBe("files/b.txt");
});

test("only media goes to the mini player", () => {
  const { result } = renderHook(() => useViewer());
  act(() => showFile("mini", file("files/a.txt", "a.txt")));
  act(() => setMini(true));
  expect(result.current?.mini).toBe(false);
  act(() => showFile("mini", file("files/a.mp3", "a.mp3")));
  act(() => setMini(true));
  expect(result.current?.mini).toBe(true);
  act(() => setMini(false));
  expect(result.current?.mini).toBe(false);
});

test("leaving the chat minimises media and closes anything else", () => {
  const { result } = renderHook(() => useViewer());
  act(() => showFile("leave", file("files/a.mp3", "a.mp3")));
  act(() => leaveFor("/chat/leave"));
  expect(result.current?.mini).toBe(false);
  act(() => leaveFor("/os"));
  expect(result.current?.mini).toBe(true);
  act(() => showFile("leave", file("files/a.txt", "a.txt")));
  act(() => leaveFor("/os"));
  expect(result.current).toBeNull();
});

test("the panel keeps the width it was dragged to", () => {
  const { result } = renderHook(() => usePanelWidth());
  expect(result.current).toBe(DEFAULT_PANEL_WIDTH);
  act(() => setPanelWidth(500));
  expect(result.current).toBe(500);
});
