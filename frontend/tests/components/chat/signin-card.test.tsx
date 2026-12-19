// The sign-in pause: it reads the service, shows the one fix, and settles to a line once decided.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SignInCard } from "@/components/chat/signin-card";
import type { Entry } from "@/lib/chat-stream";
import { answer, asked, json } from "../../fetch";

type Held = Extract<Entry, { kind: "signin" }>;

function held(decided?: Held["decided"]): Held {
  return { kind: "signin", service: "github", refusal: "credential_missing", message: "no token", decided };
}

function standing(credential: string, auth = "key") {
  return { gate: "needs_credential", auth, registered: true, credential, expires_at: null };
}

test("a connected card settles to one line saying the call ran again", () => {
  render(<SignInCard entry={held("connected")} isLast busy={false} onDecide={() => {}} />);
  expect(screen.getByText("github")).toBeTruthy();
  expect(screen.getByText("the call ran again")).toBeTruthy();
});

test("a connected card while the turn resumes says the call runs again", () => {
  render(<SignInCard entry={held("connected")} isLast busy onDecide={() => {}} />);
  expect(screen.getByText("the call runs again")).toBeTruthy();
});

test("a cancelled card says the call was skipped", () => {
  render(<SignInCard entry={held("cancelled")} isLast busy={false} onDecide={() => {}} />);
  expect(screen.getByText("not connected")).toBeTruthy();
  expect(screen.getByText("the call was skipped")).toBeTruthy();
});

test("a card behind a newer turn is left as it was", () => {
  render(<SignInCard entry={held()} isLast={false} busy={false} onDecide={() => {}} />);
  expect(screen.getByText("left as it was")).toBeTruthy();
});

test("a service that cannot be read shows why, and Not now still answers", async () => {
  answer("GET /api/agent/services/github", json({ detail: "down" }, 500));
  const decided: boolean[] = [];
  render(<SignInCard entry={held()} isLast busy={false} onDecide={(c) => decided.push(c)} />);
  expect(screen.getByText("Reading the service…")).toBeTruthy();
  await screen.findByText("the service could not be read (HTTP 500)");
  expect(screen.queryByRole("button", { name: "Connect" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Not now" }));
  expect(decided).toEqual([false]);
});

test("saving a token that completes the connection resumes the call", async () => {
  let credential = "missing";
  answer("GET /api/agent/services/github", () => json(standing(credential)));
  answer("GET /api/agent/services/github/auth", json({ type: "key", place: "header", name: "Authorization", prefix: "Bearer" }));
  answer("GET /api/agent/services", json([{ name: "github", shareable: true }]));
  answer("PUT /api/agent/services/github/auth", json({}));
  answer("PUT /api/agent/credentials/github", () => {
    credential = "held";
    return json({});
  });
  const decided: boolean[] = [];
  render(<SignInCard entry={held()} isLast busy={false} onDecide={(c) => decided.push(c)} />);
  expect(screen.getByText("needs a credential before this call can run")).toBeTruthy();
  const token = await screen.findByLabelText(/^Token/);
  fireEvent.change(token, { target: { value: "test-token" } });
  const form = document.querySelector("form");
  if (!form) throw new Error("no form");
  fireEvent.submit(form);
  await waitFor(() => expect(decided).toEqual([true]));
  expect(asked.some((call) => call.method === "PUT" && call.url.endsWith("/api/agent/credentials/github"))).toBe(true);
});

test("a registered OAuth app that is owed a sign-in shows the sign-in, not the form", async () => {
  answer("GET /api/agent/services/github", json(standing("missing", "oauth")));
  answer("GET /api/agent/services/github/auth", json({ detail: "none" }, 404));
  answer("GET /api/agent/services", json({ detail: "x" }, 500));
  render(<SignInCard entry={{ ...held(), refusal: "sign_in_required" }} isLast busy={false} onDecide={() => {}} />);
  await screen.findByRole("button", { name: "Sign in" });
  expect(screen.queryByRole("button", { name: "Connect" })).toBeNull();
});

test("a scheme that cannot be read shows why", async () => {
  answer("GET /api/agent/services/github", json(standing("missing")));
  answer("GET /api/agent/services/github/auth", json({}, 500));
  render(<SignInCard entry={held()} isLast busy={false} onDecide={() => {}} />);
  await screen.findByText("the scheme could not be read (HTTP 500)");
});
