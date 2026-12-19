// A timer row stops or deletes its timer after asking, from its buttons or its right-click menu.
import "@/components/os/apps";
import Link from "next/link";
import { expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TimerActions, TimerMenu } from "@/components/vasishta/timer-actions";
import { answer, asked, json } from "../../fetch";
import { router } from "../../next";

test("a live timer offers Stop and Remove, a stopped one Remove alone", () => {
  const { unmount } = render(<TimerActions id="t1" label="Daily report" state="live" />);
  expect(screen.getByRole("button", { name: "Stop Daily report" })).toBeDefined();
  unmount();
  render(<TimerActions id="t1" label="Daily report" state="stopped" />);
  expect(screen.queryByRole("button", { name: "Stop Daily report" })).toBeNull();
  expect(screen.getByRole("button", { name: "Remove Daily report" })).toBeDefined();
});

test("Stop asks first, then stops the timer", async () => {
  answer("POST /api/agent/timers/t1/stop", json({}));
  render(<TimerActions id="t1" label="Daily report" state="live" />);
  fireEvent.click(screen.getByRole("button", { name: "Stop Daily report" }));
  expect(screen.getByText("Stop Daily report?")).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Stop timer" }));
  await waitFor(() => expect(asked.map((call) => `${call.method} ${call.url}`)).toEqual(["POST /api/agent/timers/t1/stop"]));
  await waitFor(() => expect(screen.queryByText("Stop Daily report?")).toBeNull());
});

test("Remove asks first, then deletes the timer", async () => {
  answer("DELETE /api/agent/timers/t1", json({}));
  render(<TimerActions id="t1" label="Daily report" state="stopped" />);
  fireEvent.click(screen.getByRole("button", { name: "Remove Daily report" }));
  expect(screen.getByText("Delete Daily report?")).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Delete timer" }));
  await waitFor(() => expect(asked.map((call) => call.method)).toEqual(["DELETE"]));
});

test("a refused stop keeps the question open", async () => {
  answer("POST /api/agent/timers/t1/stop", json({ error: "busy" }, 409));
  render(<TimerActions id="t1" label="Daily report" state="live" />);
  fireEvent.click(screen.getByRole("button", { name: "Stop Daily report" }));
  fireEvent.click(screen.getByRole("button", { name: "Stop timer" }));
  await waitFor(() => expect(asked.length).toBe(1));
  await waitFor(() => expect(screen.getByRole("button", { name: "Stop timer" }).hasAttribute("disabled")).toBe(false));
  expect(screen.getByText("Stop Daily report?")).toBeDefined();
});

test("Cancel closes the question and sends nothing", async () => {
  render(<TimerActions id="t1" label="Daily report" state="live" />);
  fireEvent.click(screen.getByRole("button", { name: "Stop Daily report" }));
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByText("Stop Daily report?")).toBeNull());
  expect(asked).toEqual([]);
});

function menuRow(state: string) {
  return render(
    <TimerMenu id="t1" label="Daily report" state={state} href="/clock/t1" cron="0 9 * * *">
      <Link href="/clock/t1">Daily report</Link>
    </TimerMenu>,
  );
}

test("the row's menu opens the timer's page", async () => {
  menuRow("live");
  fireEvent.contextMenu(screen.getByRole("link", { name: "Daily report" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Open" }));
  expect(router.pushed).toEqual(["/clock/t1"]);
});

test("the row's menu asks before it stops a live timer", async () => {
  menuRow("live");
  fireEvent.contextMenu(screen.getByRole("link", { name: "Daily report" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Stop…" }));
  expect(await screen.findByText("Stop Daily report?")).toBeDefined();
});

test("a stopped timer's menu offers Delete and no Stop", async () => {
  menuRow("stopped");
  fireEvent.contextMenu(screen.getByRole("link", { name: "Daily report" }));
  expect(screen.queryByRole("menuitem", { name: "Stop…" })).toBeNull();
  fireEvent.click(await screen.findByRole("menuitem", { name: "Delete…" }));
  expect(await screen.findByText("Delete Daily report?")).toBeDefined();
});
