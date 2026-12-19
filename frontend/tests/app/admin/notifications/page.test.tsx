// The notifications page: unread and read, chosen by the filter in the address.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { answer, asked, json } from "../../../fetch";
import { resolved } from "../../server";
import NotificationsPage from "@/app/admin/notifications/page";

function note(id: string, message: string, read_at: string | null) {
  return { id, event_id: id, message, read_at, received_at: "2026-12-01T00:00:00Z", timer_id: null, chat: null };
}

async function page(state?: string) {
  render(await resolved(<NotificationsPage searchParams={Promise.resolve({ state })} />));
}

test("all shows unread and read messages", async () => {
  answer("/notifications/all", json([note("1", "Backup done", null), note("2", "Pushed", "2026-12-02T00:00:00Z")]));
  await page();
  expect(screen.getAllByText("Backup done").length).toBeGreaterThan(0);
  expect(screen.getAllByText("Pushed").length).toBeGreaterThan(0);
});

test("unread asks only for the unread ones", async () => {
  answer("/notifications", json([note("1", "Backup done", null)]));
  await page("unread");
  expect(asked.map((one) => new URL(one.url).pathname)).toEqual(["/notifications"]);
  expect(screen.getAllByText("Backup done").length).toBeGreaterThan(0);
});

test("a server that does not answer shows its words", async () => {
  answer("/notifications/all", json({ detail: "signed out" }, 401));
  await page("read");
  expect(screen.getAllByText(/signed out/).length).toBeGreaterThan(0);
});
