// Notepad lists the agent's notes titled by their first line, filters them, and shows the chosen one read-only.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { NotepadApp } from "@/components/os/apps/notepad";
import type { FileRow } from "@/lib/agent";
import { answer } from "../../../fetch";

const FILES: FileRow[] = [
  { path: "/sandbox/plan.md", content_type: "text/markdown", bytes: 30, name: "plan.md" },
  { path: "/sandbox/todo.txt", content_type: "text/plain", bytes: 5, name: "todo.txt" },
  { path: "/sandbox/blank.md", content_type: "text/markdown", bytes: 0, name: "blank.md" },
  { path: "/sandbox/cat.png", content_type: "image/png", bytes: 5, name: "cat.png" },
];

function notes(): HTMLElement {
  return screen.getByRole("complementary", { name: "Notes" });
}

test("with no notes it says how to get one", () => {
  render(<NotepadApp files={[FILES[3]!]} />);
  expect(screen.getByText("No notes yet")).toBeTruthy();
});

test("each note is titled by its first line with the next words under it, the first one open", async () => {
  answer("/api/agent/files/plan.md", new Response("# Trip plan\n\nTrain at *nine*.\nHotel booked."));
  answer("/api/agent/files/todo.txt", new Response("Buy milk"));
  render(<NotepadApp files={FILES} />);
  await within(notes()).findByText("Trip plan");
  expect(within(notes()).getByText("Train at nine. Hotel booked.")).toBeTruthy();
  expect(within(notes()).getAllByText("No more text").length).toBe(2);
  expect(within(notes()).getByText("blank.md")).toBeTruthy();
  expect(within(notes()).queryByText("cat.png")).toBeNull();
  const note = screen.getByRole("region", { name: "Note" });
  expect(within(note).getByRole("link", { name: "Download" }).getAttribute("href")).toBe("/api/agent/files/plan.md");
  expect(await within(note).findByRole("heading", { name: "Trip plan" })).toBeTruthy();
});

test("a click opens another note, and the filter finds notes by their text", async () => {
  answer("/api/agent/files/plan.md", new Response("# Trip plan"));
  answer("/api/agent/files/todo.txt", new Response("Buy milk"));
  render(<NotepadApp files={FILES} />);
  fireEvent.click(await within(notes()).findByRole("button", { name: /Buy milk/ }));
  expect(within(notes()).getByRole("button", { name: /Buy milk/ }).getAttribute("aria-current")).toBe("true");
  fireEvent.change(screen.getByLabelText("Filter notes"), { target: { value: "milk" } });
  expect(within(notes()).queryByText("Trip plan")).toBeNull();
  fireEvent.change(screen.getByLabelText("Filter notes"), { target: { value: "zzz" } });
  expect(within(notes()).getByText("No note matches.")).toBeTruthy();
});
