// First run makes the admin at the reserved username, checks the password twice, and lands in a new chat.
import { expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SetupFlow } from "@/components/vasishta/setup-flow";
import { answer, asked, json } from "../../fetch";
import { router } from "../../next";

function fill(password: string, confirm: string) {
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Amy" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: password } });
  fireEvent.change(screen.getByLabelText("Confirm"), { target: { value: confirm } });
}

test("the username is the reserved one and cannot be changed", () => {
  render(<SetupFlow unreachable={null} admin="admin" />);
  const username = screen.getByLabelText("Username") as HTMLInputElement;
  expect(username.value).toBe("admin");
  expect(username.readOnly).toBe(true);
});

test("passwords that differ are said not to match", () => {
  render(<SetupFlow unreachable={null} admin="admin" />);
  fill("a-long-test-password", "another-password");
  expect(screen.getByText("The passwords don’t match.")).toBeDefined();
  expect(screen.getByRole("button", { name: "Create and sign in" }).hasAttribute("disabled")).toBe(true);
});

test("a made admin lands in a new chat", async () => {
  answer("POST /api/agent/setup", json({}));
  render(<SetupFlow unreachable={null} admin="admin" />);
  fill("a-long-test-password", "a-long-test-password");
  fireEvent.click(screen.getByRole("button", { name: "Create and sign in" }));
  await waitFor(() => expect(router.pushed).toEqual(["/chat/new"]));
  expect(JSON.parse(asked[0]?.body ?? "{}")).toEqual({ username: "admin", name: "Amy", password: "a-long-test-password" });
});

test("a refused setup says why", async () => {
  answer("POST /api/agent/setup", json({ detail: "already set up" }, 409));
  render(<SetupFlow unreachable={null} admin="admin" />);
  fill("a-long-test-password", "a-long-test-password");
  fireEvent.click(screen.getByRole("button", { name: "Create and sign in" }));
  expect((await screen.findByRole("alert")).textContent).toBe("already set up");
  answer("POST /api/agent/setup", json({ message: "no" }, 400));
  fireEvent.click(screen.getByRole("button", { name: "Create and sign in" }));
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("no"));
  answer("POST /api/agent/setup", json({}, 502));
  fireEvent.click(screen.getByRole("button", { name: "Create and sign in" }));
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("setup failed (HTTP 502)"));
});

test("an agent out of reach is said at once", () => {
  render(<SetupFlow unreachable="cannot reach the agent" admin="admin" />);
  expect(screen.getByRole("alert").textContent).toBe("cannot reach the agent");
});
