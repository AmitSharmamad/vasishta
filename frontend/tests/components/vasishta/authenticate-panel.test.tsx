// The sign-in panel opens the vendor's page, then asks where the service stands until it is connected or it gives up.
import "@/components/os/apps";
import { afterEach, beforeEach, expect, mock, spyOn, test } from "bun:test";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { AuthenticatePanel } from "@/components/vasishta/authenticate-panel";
import { answer, asked, json } from "../../fetch";

const realSetTimeout = globalThis.setTimeout;
let opened: string[] = [];

beforeEach(() => {
  opened = [];
  spyOn(window, "open").mockImplementation((url?: string | URL) => {
    opened.push(String(url));
    return null;
  });
  // The panel asks again every 1.6 seconds; here it asks again at once.
  spyOn(globalThis, "setTimeout").mockImplementation(((callback: () => void, ms?: number) =>
    realSetTimeout(callback, ms === 1600 ? 0 : ms)) as typeof setTimeout);
});

afterEach(() => {
  mock.restore();
});

/** Waits until `check` holds, a few milliseconds at a time. Testing Library's own waitFor
 *  takes a stood-in setTimeout for fake timers, so the wait here is by hand. */
async function until(check: () => boolean): Promise<void> {
  for (let tries = 0; tries < 100 && !check(); tries++) {
    await act(() => new Promise<void>((resolve) => realSetTimeout(resolve, 10)));
  }
  expect(check()).toBe(true);
}

test("before signing in the panel says how it goes", () => {
  render(<AuthenticatePanel slug="github" initialGate="authenticate" />);
  expect(screen.getByRole("heading", { name: "Sign in" })).toBeDefined();
  expect(screen.getByRole("status").textContent).toBe("Sign in with the vendor in a new tab. This updates when you’re done.");
  expect(screen.getByText("Sign-in needed")).toBeDefined();
});

test("Sign in opens the vendor's page and waits until the service is connected", async () => {
  let reads = 0;
  answer("GET /api/agent/services/github", () => {
    reads += 1;
    return json({ gate: reads < 2 ? "authenticate" : "ready" });
  });
  let signedIn = 0;
  render(<AuthenticatePanel slug="github" initialGate="authenticate" embedded onSignedIn={() => signedIn++} />);
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  expect(opened).toEqual(["/api/agent/oauth/github"]);
  expect(screen.getByRole("status").textContent).toBe("Approve the sign-in in the new tab…");
  expect(screen.getByRole("button", { name: /Waiting for sign-in/ }).hasAttribute("disabled")).toBe(true);
  await until(() => signedIn === 1);
  expect(screen.getByRole("status").textContent).toBe("Signed in. You’re connected.");
  expect(screen.getByRole("button", { name: /Sign in again/ })).toBeDefined();
  expect(reads).toBe(2);
});

test("a read that fails is tried again", async () => {
  let reads = 0;
  answer("GET /api/agent/services/github", () => {
    reads += 1;
    return reads < 2 ? json({}, 502) : json({ gate: "ready" });
  });
  let signedIn = 0;
  render(<AuthenticatePanel slug="github" initialGate="authenticate" onSignedIn={() => signedIn++} />);
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  await until(() => signedIn === 1);
  expect(asked.length).toBe(2);
});

test("after minutes of silence the panel stops asking and says to try again", async () => {
  answer("GET /api/agent/services/github", json({ gate: "authenticate" }));
  render(<AuthenticatePanel slug="github" initialGate="authenticate" />);
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  spyOn(performance, "now").mockReturnValue(Number.MAX_SAFE_INTEGER);
  await until(() => screen.getByRole("status").textContent === "Still not signed in. Try again.");
  expect(screen.getByRole("button", { name: "Sign in" }).hasAttribute("disabled")).toBe(false);
});

test("signing in again on a connected service opens the page and claims nothing", () => {
  render(<AuthenticatePanel slug="github" initialGate="ready" />);
  fireEvent.click(screen.getByRole("button"));
  expect(opened).toEqual(["/api/agent/oauth/github"]);
  expect(screen.getByRole("status").textContent).toBe("Finish signing in in the new tab.");
  expect(asked).toEqual([]);
});
