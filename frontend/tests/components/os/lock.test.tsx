// The lock screen: a clock and what waits since you left; a click or a key asks for the password, which signs in again.
import { expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { NotificationRow } from "@/lib/agent";
import { LockScreen, LoginScreen } from "@/components/os/lock";
import { answer, asked, json } from "../../fetch";

function note(id: string, read: boolean): NotificationRow {
  return { id, event_id: `e${id}`, message: `message ${id}`, read_at: read ? "2026-12-19T09:00:00Z" : null, received_at: "2026-12-19T10:00:00Z", timer_id: null, chat: null };
}

test("locked, it shows the unread notifications and how to unlock", async () => {
  answer("GET /notifications/all", json([note("1", false), note("2", true)]));
  answer("GET /timers", json([]));
  render(<LockScreen who="amara" username="amara" onUnlock={() => {}} />);
  expect(screen.getByRole("dialog", { name: "Locked" })).toBeTruthy();
  expect(screen.getByRole("img", { name: "Click or press any key to unlock" })).toBeTruthy();
  await waitFor(() => expect(screen.getByText("message 1")).toBeTruthy());
  expect(screen.queryByText("message 2")).toBeNull();
});

test("Escape leaves it locked; any other key asks for the password", () => {
  render(<LockScreen who="amara" username="amara" onUnlock={() => {}} />);
  fireEvent.keyDown(window, { key: "Escape" });
  expect(screen.queryByLabelText("Password")).toBeNull();
  fireEvent.keyDown(window, { key: "a" });
  expect(screen.getByLabelText("Password")).toBeTruthy();
  expect(screen.getByText("amara")).toBeTruthy();
});

test("the right password signs in again and unlocks", async () => {
  answer("POST /api/agent/login", json({}));
  let unlocked = false;
  render(<LockScreen who="amara" username="amara" onUnlock={() => (unlocked = true)} />);
  fireEvent.click(screen.getByRole("dialog", { name: "Locked" }));
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret" } });
  fireEvent.click(screen.getByRole("button", { name: "Unlock" }));
  await waitFor(() => expect(unlocked).toBe(true));
  const login = asked.find((call) => call.url === "/api/agent/login");
  expect(JSON.parse(login!.body!)).toEqual({ username: "amara", password: "secret" });
});

test("a wrong password says so and stays locked", async () => {
  answer("POST /api/agent/login", json({ detail: "no" }, 401));
  let unlocked = false;
  render(<LockScreen who="amara" username="amara" onUnlock={() => (unlocked = true)} />);
  fireEvent.click(screen.getByRole("dialog", { name: "Locked" }));
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "wrong" } });
  fireEvent.click(screen.getByRole("button", { name: "Unlock" }));
  expect(await screen.findByText("That password didn’t work. Try again.")).toBeTruthy();
  expect(unlocked).toBe(false);
});

test("with no username the password is never sent", () => {
  render(<LockScreen who={null} username={null} onUnlock={() => {}} />);
  fireEvent.keyDown(window, { key: "a" });
  expect(screen.getByText("Sign in")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret" } });
  fireEvent.click(screen.getByRole("button", { name: "Unlock" }));
  expect(asked.some((call) => call.url === "/api/agent/login")).toBe(false);
});

test("the login screen is the sign-in form on the lock ground", () => {
  render(<LoginScreen unreachable={null} />);
  expect(screen.getByText("Sign in", { selector: "span" })).toBeTruthy();
  expect(document.querySelector("[data-os-desktop]")).toBeTruthy();
  expect(screen.getAllByRole("textbox").length).toBeGreaterThan(0);
});
