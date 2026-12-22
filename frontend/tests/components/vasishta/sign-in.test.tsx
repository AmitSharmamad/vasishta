// The sign-in form sends the username and password, lands where it was sent from, and shows a refusal.
import { expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SignInForm } from "@/components/vasishta/sign-in";
import { answer, asked, json } from "../../fetch";
import { router } from "../../next";

function fill(username: string, password: string) {
  fireEvent.change(screen.getByLabelText("Username"), { target: { value: username } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: password } });
}

test("Sign in waits for both fields", () => {
  render(<SignInForm next="/chat/new" unreachable={null} />);
  expect(screen.getByRole("button", { name: "Sign in" }).hasAttribute("disabled")).toBe(true);
  fill("amy", "test-password");
  expect(screen.getByRole("button", { name: "Sign in" }).hasAttribute("disabled")).toBe(false);
});

test("a sign-in that lands goes where the user was sent from", async () => {
  answer("POST /api/agent/login", json({}));
  render(<SignInForm next="/memories" unreachable={null} />);
  fill("amy", "test-password");
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  await waitFor(() => expect(router.pushed).toEqual(["/memories"]));
  expect(JSON.parse(asked[0]?.body ?? "{}")).toEqual({ username: "amy", password: "test-password" });
});

test("a refused sign-in says why", async () => {
  answer("POST /api/agent/login", json({ detail: "wrong password" }, 401));
  render(<SignInForm next="/" unreachable={null} />);
  fill("amy", "test-password");
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  expect((await screen.findByRole("alert")).textContent).toBe("wrong password");
});

test("a refusal with a message, or with nothing, says that", async () => {
  answer("POST /api/agent/login", json({ message: "locked out" }, 423));
  render(<SignInForm next="/" unreachable={null} />);
  fill("amy", "test-password");
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  expect((await screen.findByRole("alert")).textContent).toBe("locked out");
  answer("POST /api/agent/login", json({}, 500));
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("sign-in failed (HTTP 500)"));
});

test("an agent out of reach is said before anything is sent, under the brand", () => {
  render(<SignInForm next="/" unreachable="cannot reach the agent" />);
  expect(screen.getByRole("alert").textContent).toBe("cannot reach the agent");
  expect(screen.getByText("Vasishta")).toBeDefined();
  expect(screen.getByText("operator agent over a finite action space")).toBeDefined();
});

test("a server that does not answer is said, and Sign in can be pressed again", async () => {
  answer("POST /api/agent/login", () => Promise.reject(new TypeError("no server")));
  render(<SignInForm next="/" unreachable={null} />);
  fill("amy", "test-password");
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  expect((await screen.findByRole("alert")).textContent).toBe("cannot reach the agent — is it running?");
  expect(screen.getByRole("button", { name: "Sign in" }).hasAttribute("disabled")).toBe(false);
});
