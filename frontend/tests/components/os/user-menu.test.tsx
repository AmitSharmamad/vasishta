// Who is signed in, at the bar's right end: Settings, Lock and Log out, which ends the token and goes to the front page.
import { expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { UserMenu } from "@/components/os/user-menu";
import { answer, asked, json } from "../../fetch";
import { router } from "../../next";

function openMenu(name: string) {
  fireEvent.pointerDown(screen.getByRole("button", { name }), { button: 0, ctrlKey: false, pointerType: "mouse" });
}

test("the menu names who is signed in, and its rows open Settings and lock", () => {
  const pressed: string[] = [];
  render(<UserMenu who="amara" onLock={() => pressed.push("lock")} onSettings={() => pressed.push("settings")} />);
  openMenu("amara, account");
  expect(screen.getByText("amara")).toBeTruthy();
  fireEvent.click(screen.getByRole("menuitem", { name: "Settings" }));
  openMenu("amara, account");
  fireEvent.click(screen.getByRole("menuitem", { name: "Lock" }));
  expect(pressed).toEqual(["settings", "lock"]);
});

test("before the name arrives the button is the account's", () => {
  render(<UserMenu who={null} onLock={() => {}} onSettings={() => {}} />);
  openMenu("Account");
  expect(screen.getByText("Signed in")).toBeTruthy();
});

test("Log out ends the token on the server and goes to the front page", async () => {
  answer("POST /api/agent/logout", json({}));
  render(<UserMenu who="amara" onLock={() => {}} onSettings={() => {}} />);
  openMenu("amara, account");
  fireEvent.click(screen.getByRole("menuitem", { name: "Log out" }));
  await waitFor(() => expect(router.pushed).toEqual(["/"]));
  expect(asked.map((call) => `${call.method} ${call.url}`)).toEqual(["POST /api/agent/logout"]);
});
