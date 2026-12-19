// The side panel draws the open file or element by its view's component, and says so when none shows it.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { answer } from "../../../fetch";
import { PanelView } from "@/components/chat/render/panel";

const FILE = { staged_file: "/files/clip.mp4", content_type: "video/mp4", bytes: 10, name: "clip.mp4" };

test("a file no component shows says so", () => {
  render(<PanelView session="chat-panel" file={FILE} view={null} />);
  expect(screen.getByText(/No viewer for this file type/)).toBeTruthy();
});

test("an unknown view says so too", () => {
  render(<PanelView session="chat-panel" file={FILE} view="Hologram" />);
  expect(screen.getByText(/No viewer for this file type/)).toBeTruthy();
});

const PAGE = { staged_file: "/files/page.html", content_type: "text/html", bytes: 10, name: "page.html" };

test("a file with its view draws that view's viewer under its label", async () => {
  answer("GET /api/agent/files/page.html", new Response("<p>hi</p>"));
  render(<PanelView session="chat-panel" file={PAGE} view="Html" label="My page" />);
  const frame = await screen.findByTitle("My page");
  expect(frame.getAttribute("srcdoc")).toBe("<p>hi</p>");
});

test("an element draws by its own type", async () => {
  answer("GET /api/agent/files/other.html", new Response("<p>other</p>"));
  render(<PanelView session="chat-panel" file={null} element={{ type: "Html", props: { path: "/files/other.html", name: "Other" } }} view={null} />);
  expect(await screen.findByTitle("Other")).toBeTruthy();
});
