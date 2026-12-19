// The desktop draws each of its own apps from the data a window was read with.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { DesktopApp, type DesktopAppData } from "@/components/os/apps/desktop-app";
import { shownWithNothingOpen } from "./played";

/** Each app the desktop draws, and a text that shows it is that app. */
const SHOWN: [DesktopAppData, string | (() => string)][] = [
  [{ kind: "files", memories: [] }, "Nothing here yet"],
  [{ kind: "sandbox", files: [], apps: [] }, "No files yet"],
  [{ kind: "applications", services: [], service: null, documents: [], open: null, panel: null }, "No services yet"],
  [{ kind: "store", catalog: [] }, "New on your desktop."],
  [{ kind: "installer", file: null, remove: null }, "Nothing to install"],
  [{ kind: "benchmark", charts: { tasks: [], runs: [] } }, "No tasks to show yet"],
  [{ kind: "music", files: [] }, "Nothing playing"],
  [{ kind: "videos", files: [] }, "No videos yet"],
  [{ kind: "gallery", files: [] }, "No images and PDFs yet"],
  [{ kind: "notepad", files: [] }, "No notes yet"],
  [{ kind: "browser", file: null }, "Pages open in a tab of your browser"],
  [{ kind: "text-editor" }, () => shownWithNothingOpen("/text-editor", "Text Editor")],
  [{ kind: "spreadsheet" }, () => shownWithNothingOpen("/spreadsheet", "Spreadsheet")],
  [{ kind: "documents" }, () => shownWithNothingOpen("/documents", "Documents")],
  [{ kind: "slides" }, () => shownWithNothingOpen("/slides", "Slides")],
  [{ kind: "excalidraw" }, () => shownWithNothingOpen("/excalidraw", "Excalidraw")],
  [{ kind: "charts" }, () => shownWithNothingOpen("/charts", "Charts")],
  [{ kind: "help", help: null }, "The manual isn’t here"],
  [{ kind: "monitor", running: { webhooks: [], timers: [] } }, "Chats running"],
];

for (const [app, text] of SHOWN) {
  test(`the ${app.kind} window shows its app`, () => {
    const expected = typeof text === "string" ? text : text();
    render(<DesktopApp app={app} />);
    expect(screen.getAllByText(expected).length).toBeGreaterThan(0);
  });
}

test("a package's window shows its page in a frame", () => {
  render(<DesktopApp app={{ kind: "package", name: "raga", entry: "index.html", file: null }} />);
  expect(screen.getByTitle("raga").getAttribute("src")).toBe("/api/agent/apps/raga/index.html");
});

test("the chats window shows its tabs", () => {
  render(<DesktopApp app={{ kind: "chats", models: null, prompt: null, chats: [] }} />);
  expect(screen.getByRole("group", { name: "Open chats" })).toBeTruthy();
});
