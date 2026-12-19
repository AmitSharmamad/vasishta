// The memories list shows each memory's first line and use, opens one in a sheet, and forgets it after asking.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoriesConsole } from "@/components/vasishta/memories-console";
import type { MemoryRow } from "@/lib/agent";
import { answer, asked, json } from "../../fetch";
import { router } from "../../next";

function memory(given: Partial<MemoryRow>): MemoryRow {
  return {
    id: "0123abcd-4567-89ef-0000-000000000000",
    user_id: "u1",
    kind: "fact",
    body: "Prefers dark mode\nand quiet sounds",
    pinned: false,
    created_at: "2026-10-21T10:00:00Z",
    updated_at: "2026-10-21T10:00:00Z",
    shown: 1,
    used: 0,
    last_used_at: null,
    ...given,
  };
}

const fact = memory({});
const rule = memory({ id: "r2", kind: "procedure", body: "Ship on Fridays", pinned: true, used: 3, shown: 5, last_used_at: "2026-10-21T10:00:00Z" });

function show(open?: string) {
  return render(
    <MemoriesConsole rows={[fact, rule]} all={[fact, rule]} open={open} closeHref="/memories?page=2" footer={<p>2 memories</p>} />,
  );
}

test("each row shows the memory's first line and how it was used", () => {
  show();
  expect(screen.getByText("Prefers dark mode")).toBeDefined();
  expect(screen.getByText(/Fact · Never used/)).toBeDefined();
  expect(screen.getByText(/Pinned rule · Procedure · Used 3 times, last/)).toBeDefined();
  expect(screen.getByText("2 memories")).toBeDefined();
});

test("a row links to its memory and keeps the list's own address", () => {
  show();
  const link = screen.getByRole("link", { name: /Prefers dark mode/ });
  expect(link.getAttribute("href")).toBe("/memories?page=2&open=0123abcd-4567-89ef-0000-000000000000");
});

test("the open memory shows in full with its facts", () => {
  show("r2");
  expect(screen.getByRole("dialog")).toBeDefined();
  expect(screen.getByRole("heading", { name: "Procedure" })).toBeDefined();
  expect(screen.getByText(/Used 3 times · last used/)).toBeDefined();
  expect(screen.getByText("5 times")).toBeDefined();
  expect(screen.getByText("r2")).toBeDefined();
});

test("a memory used once and never last used says so", () => {
  render(<MemoriesConsole rows={[]} all={[memory({ used: 1, shown: 1 })]} open={fact.id} closeHref="/memories" footer={null} />);
  expect(screen.getByText(/Used 1 time · last used/)).toBeDefined();
  expect(screen.getByText("never")).toBeDefined();
  expect(screen.getByText("1 time")).toBeDefined();
  expect(screen.getByText("0123abcd4567")).toBeDefined();
});

test("closing the sheet goes back to the list", async () => {
  show("r2");
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  await waitFor(() => expect(router.pushed).toEqual(["/memories?page=2"]));
});

test("Forget asks first, then deletes the memory and closes the sheet", async () => {
  answer("DELETE /api/agent/memories/r2", json({}));
  show("r2");
  fireEvent.click(screen.getByRole("button", { name: "Forget…" }));
  expect(screen.getByText("Forget this memory?")).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Forget memory" }));
  await waitFor(() => expect(router.pushed).toEqual(["/memories?page=2"]));
  expect(asked.map((call) => call.method)).toEqual(["DELETE"]);
});

test("a refused forget keeps the sheet open", async () => {
  answer("DELETE /api/agent/memories/r2", json({ error: "locked" }, 423));
  show("r2");
  fireEvent.click(screen.getByRole("button", { name: "Forget…" }));
  fireEvent.click(screen.getByRole("button", { name: "Forget memory" }));
  await waitFor(() => expect(asked.length).toBe(1));
  await waitFor(() => expect(screen.getByRole("button", { name: "Forget memory" }).hasAttribute("disabled")).toBe(false));
  expect(router.pushed).toEqual([]);
});

test("a row's menu shows its day on the Timeline", async () => {
  show();
  fireEvent.contextMenu(screen.getByRole("link", { name: /Ship on Fridays/ }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Show in Timeline" }));
  expect(router.pushed).toEqual(["/journey?day=2026-10-21"]);
});

test("a row's menu opens the memory", async () => {
  show();
  fireEvent.contextMenu(screen.getByRole("link", { name: /Ship on Fridays/ }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Open" }));
  expect(router.pushed).toEqual(["/memories?page=2&open=r2"]);
});

test("a row's menu forgets the memory after the same question", async () => {
  answer("DELETE /api/agent/memories/r2", json({}));
  show();
  fireEvent.contextMenu(screen.getByRole("link", { name: /Ship on Fridays/ }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Forget…" }));
  expect(await screen.findByText("Forget this memory?")).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Forget" }));
  await waitFor(() => expect(asked.map((call) => call.method)).toEqual(["DELETE"]));
});
