// A media app opens what its address names: the library or the file under its bar, a memory or a document as text, a chart, or what was opened here.
import "@/components/os/apps";
import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { MediaApp } from "@/components/os/apps/media-app";
import { remember } from "@/components/os/apps/media";
import { shownWithNothingOpen } from "./played";
import { answer, json } from "../../../fetch";
import { router, routerState } from "../../../next";
import { standInCanvas, type Canvases } from "../../../stand-ins/canvas";

let canvases: Canvases;
let stopServing = () => {};

beforeEach(() => {
  canvases = standInCanvas();
});

afterEach(() => {
  canvases.restore();
  stopServing();
  stopServing = () => {};
});

/** Object URLs the stand-in fetch cannot read: each blob is served from a plain path instead, as it was made. */
function serveBlobs() {
  const made = spyOn(URL, "createObjectURL").mockImplementation((blob) => {
    const path = `/blob/${made.mock.calls.length}`;
    answer(path, () => new Response(blob as Blob));
    return path;
  });
  const revoked = spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  stopServing = () => {
    made.mockRestore();
    revoked.mockRestore();
  };
}

/** The window's address opening `props` in `view`. */
function opening(view: string, props: Record<string, unknown>) {
  routerState.search = new URLSearchParams({ view, item: JSON.stringify(props) }).toString();
}

test("Gallery with nothing open is its library", () => {
  render(<MediaApp app="/gallery" files={[{ path: "/sandbox/cat.png", content_type: "image/png", bytes: 1, name: "cat.png" }]} />);
  expect(screen.getByText("cat.png")).toBeTruthy();
});

test("Gallery opens an image under a bar that goes back to the library and downloads it", async () => {
  opening("Image", { path: "/sandbox/cat.png", name: "cat.png" });
  render(<MediaApp app="/gallery" />);
  expect(screen.getByText("cat.png")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Download" }).getAttribute("href")).toBe("/api/agent/files/cat.png");
  fireEvent.click(screen.getByRole("button", { name: "Library" }));
  expect(router.pushed).toEqual(["/gallery"]);
});

test("a file a chat opened names its chat on the bar", () => {
  remember({ id: "media-app-test", kind: "Image", element: { type: "Image", props: { path: "/sandbox/from-chat.png" } }, label: "From the chat", session: "c4" });
  opening("Image", { path: "/sandbox/from-chat.png" });
  render(<MediaApp app="/gallery" />);
  expect(screen.getByText("From the chat")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Open chat" }));
  expect(router.pushed).toEqual(["/os?chat=c4"]);
});

test("Videos with nothing open is its library, and with a video open plays it", () => {
  const { unmount } = render(<MediaApp app="/videos" files={[]} />);
  expect(screen.getByText("No videos yet")).toBeTruthy();
  unmount();
  opening("Video", { path: "/sandbox/clip.mp4", name: "clip.mp4" });
  render(<MediaApp app="/videos" />);
  expect(screen.getByText("clip.mp4")).toBeTruthy();
});

test("Music opens its own player", () => {
  render(<MediaApp app="/music" files={[]} />);
  expect(screen.getByRole("heading", { name: "Nothing playing" })).toBeTruthy();
});

test("an address that does not read opens nothing", () => {
  routerState.search = "view=TextFile&item=%7Bbroken";
  const expected = shownWithNothingOpen("/text-editor", "Text Editor");
  render(<MediaApp app="/text-editor" />);
  expect(screen.getByText(expected)).toBeTruthy();
});

test("Text Editor opens a text file with the side pane's own view", async () => {
  answer("/api/agent/files/a.md", new Response("# Title"));
  opening("TextFile", { path: "/sandbox/a.md", name: "a.md", content_type: "text/markdown" });
  render(<MediaApp app="/text-editor" />);
  await screen.findByRole("heading", { name: "Title" });
  expect(screen.getByRole("button", { name: "Text Editor" })).toBeTruthy();
});

test("a memory reads as markdown, and one forgotten says so", async () => {
  answer("GET /api/agent/memories", json([{ id: "m-1", body: "## Likes tea", kind: "fact", pinned: false, user_id: "u", created_at: "", updated_at: "" }]));
  serveBlobs();
  opening("Memory", { id: "m-1" });
  const { unmount } = render(<MediaApp app="/text-editor" />);
  expect(screen.getByText("Loading memory…")).toBeTruthy();
  await screen.findByRole("heading", { name: "Likes tea" });
  unmount();
  opening("Memory", { id: "gone" });
  render(<MediaApp app="/text-editor" />);
  await screen.findByText("This memory is gone: the agent forgot it, or it was never kept.");
});

test("a service's document reads as indented JSON, and one removed says so", async () => {
  answer("GET /api/agent/documents/d1", json({ service: "shop", id: "d1", key: "k", searchable: "", content: '{"a":1}' }));
  serveBlobs();
  opening("Document", { id: "d1" });
  const { unmount, container } = render(<MediaApp app="/text-editor" />);
  expect(screen.getByText("Loading document…")).toBeTruthy();
  await screen.findByText('"a": 1', { exact: false });
  expect(container.querySelector(".cm-editor")).toBeTruthy();
  unmount();
  opening("Document", { id: "d2" });
  render(<MediaApp app="/text-editor" />);
  await screen.findByText("This document is gone: its service was removed, or it never was.");
});

test("Charts draws a chart file named for its file", async () => {
  answer("/api/agent/files/sales.json", json({ type: "line", data: { labels: ["a"], datasets: [{ data: [1] }] } }));
  opening("Chart", { path: "/sandbox/sales.json" });
  render(<MediaApp app="/charts" />);
  await screen.findByRole("img", { name: "sales.json" });
});

test("an app with nothing open lists what was opened here, and a click opens it again", () => {
  remember({ id: "media-app-slides", kind: "Pptx", element: { type: "Pptx", props: { path: "/sandbox/deck.pptx" } }, label: "The deck", session: "c5" });
  render(<MediaApp app="/slides" />);
  expect(screen.getByText("Opened on this desktop")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /The deck/ }));
  expect(router.pushed).toEqual([`/slides?view=Pptx&item=${encodeURIComponent(JSON.stringify({ path: "/sandbox/deck.pptx", playing: true }))}`]);
});
