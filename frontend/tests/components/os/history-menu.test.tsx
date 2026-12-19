// The chat's history on its name in the bar: New chat first, then the chats by day, read again on every open.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ChatRow } from "@/lib/agent";
import { DesktopOpen } from "@/components/os/open";
import { HistoryMenu } from "@/components/os/history-menu";
import { answer, json } from "../../fetch";

function chat(id: string, name: string): ChatRow {
  const now = new Date().toISOString();
  return { id, name, at: now, started: now };
}

test("opened, it reads the chats again and lists them with this one lit", async () => {
  answer("GET /api/agent/chats", json({ count: 2, total: 2, offset: 0, chats: [chat("a", "Tea plans"), chat("b", "Trip")] }));
  render(<HistoryMenu chat="b" chats={[chat("a", "Old name")]} label="Trip" />);
  fireEvent.click(screen.getByRole("button", { name: /your chats/ }));
  expect(screen.getByRole("link", { name: "New chat" }).getAttribute("href")).toBe("/chat/new");
  await waitFor(() => expect(screen.getByRole("link", { name: "Tea plans" })).toBeTruthy());
  expect(screen.getByRole("link", { name: "Trip" }).getAttribute("aria-current")).toBe("page");
  expect(screen.getByRole("link", { name: "Tea plans" }).getAttribute("href")).toBe("/os?chat=a");
  expect(screen.getByText("Today")).toBeTruthy();
});

test("with no chats it says so, and a refused read keeps what it had", () => {
  render(<HistoryMenu chat={null} chats={[]} label="New chat" />);
  fireEvent.click(screen.getByRole("button", { name: /your chats/ }));
  expect(screen.getByText("No chats yet")).toBeTruthy();
});

test("a chat's menu opens it through the desktop and closes the list", async () => {
  answer("GET /api/agent/chats", json({ count: 1, total: 1, offset: 0, chats: [chat("a", "Tea plans")] }));
  const opened: [string, boolean][] = [];
  render(
    <DesktopOpen.Provider value={(href, fresh) => opened.push([href, fresh])}>
      <HistoryMenu chat={null} chats={[]} label="Chat" />
    </DesktopOpen.Provider>,
  );
  fireEvent.click(screen.getByRole("button", { name: /your chats/ }));
  const row = await screen.findByRole("link", { name: "Tea plans" });
  fireEvent.contextMenu(row);
  fireEvent.click(screen.getByRole("menuitem", { name: "Open in new window" }));
  expect(opened).toEqual([["/chat/a", true]]);
  await waitFor(() => expect(screen.queryByRole("link", { name: "Tea plans" })).toBeNull());
});
