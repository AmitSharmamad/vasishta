// The admin adds a user with a username, a name and a long enough password, and sees the refusal when there is one.
import { expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AddUserForm } from "@/components/vasishta/add-user-form";
import { answer, asked, json } from "../../fetch";

function fill(password: string) {
  fireEvent.change(screen.getByLabelText("Username"), { target: { value: "bo" } });
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Bo" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: password } });
}

test("a password under twelve characters is marked and cannot be sent", () => {
  render(<AddUserForm />);
  fill("short");
  expect(screen.getByLabelText("Password").getAttribute("aria-invalid")).toBe("true");
  expect(screen.getByRole("button", { name: "Add user" }).hasAttribute("disabled")).toBe(true);
});

test("an added user is named, and the form empties", async () => {
  answer("POST /api/agent/users", json({}));
  render(<AddUserForm />);
  fill("a-long-test-password");
  fireEvent.click(screen.getByRole("button", { name: "Add user" }));
  expect((await screen.findByRole("status")).textContent).toBe("bo can sign in now.");
  expect((screen.getByLabelText("Username") as HTMLInputElement).value).toBe("");
  expect(JSON.parse(asked[0]?.body ?? "{}")).toEqual({ username: "bo", name: "Bo", password: "a-long-test-password" });
});

test("a refusal shows its detail, its message, or the status", async () => {
  answer("POST /api/agent/users", json({ detail: "username taken" }, 409));
  render(<AddUserForm />);
  fill("a-long-test-password");
  fireEvent.click(screen.getByRole("button", { name: "Add user" }));
  expect((await screen.findByRole("alert")).textContent).toBe("username taken");
  answer("POST /api/agent/users", json({ message: "admins only" }, 403));
  fireEvent.click(screen.getByRole("button", { name: "Add user" }));
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("admins only"));
  answer("POST /api/agent/users", json({}, 500));
  fireEvent.click(screen.getByRole("button", { name: "Add user" }));
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("could not add the user (HTTP 500)"));
});

test("an agent out of reach says so", async () => {
  answer("POST /api/agent/users", () => {
    throw new Error("offline");
  });
  render(<AddUserForm />);
  fill("a-long-test-password");
  fireEvent.click(screen.getByRole("button", { name: "Add user" }));
  expect((await screen.findByRole("alert")).textContent).toBe("cannot reach the agent — is it running?");
});
