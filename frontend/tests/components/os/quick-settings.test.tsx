// Quick settings: who is signed in with Settings, Lock and Log out; tiles for the prefs; how the services stand.
import { afterEach, expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PREF_DEFAULTS, readPrefs, setPref } from "@/lib/prefs";
import { QuickSettings } from "@/components/os/quick-settings";
import { answer, json } from "../../fetch";
import { router } from "../../next";

afterEach(() => {
  setPref("showThinking", PREF_DEFAULTS.showThinking);
  setPref("showTools", PREF_DEFAULTS.showTools);
  setPref("view", PREF_DEFAULTS.view);
});

function openQuick(chat: string | null = null, who: string | null = "amara") {
  const said: string[] = [];
  render(<QuickSettings chat={chat} who={who} models={null} onOpen={(href) => said.push(`open ${href}`)} onLock={() => said.push("lock")} />);
  fireEvent.click(screen.getByRole("button", { name: "Quick settings" }));
  return said;
}

test("the header names who is signed in and opens Settings or locks", () => {
  const said = openQuick();
  expect(screen.getByText("amara")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Settings" }));
  fireEvent.click(screen.getByRole("button", { name: "Lock" }));
  expect(said).toEqual(["open /admin/settings", "lock"]);
});

test("the tiles turn the prefs over", () => {
  openQuick();
  const thinking = screen.getByRole("button", { name: /Thinking/ });
  const before = readPrefs().showThinking;
  fireEvent.click(thinking);
  expect(readPrefs().showThinking).toBe(!before);
  fireEvent.click(screen.getByRole("button", { name: /Tool calls/ }));
  expect(readPrefs().showTools).toBe(!PREF_DEFAULTS.showTools);
  fireEvent.click(screen.getByRole("button", { name: /Agent view/ }));
  expect(readPrefs().view).toBe(PREF_DEFAULTS.view === "agent" ? "human" : "agent");
});

test("turning the desktop off goes back to the chat page", () => {
  openQuick("abc");
  fireEvent.click(screen.getByRole("button", { name: /Desktop/ }));
  expect(router.pushed).toEqual(["/chat/abc"]);
});

test("with no chat the desktop goes to a new chat", () => {
  openQuick(null, null);
  expect(screen.getByText("…")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /Desktop/ }));
  expect(router.pushed).toEqual(["/chat/new"]);
});

test("the services say how many are ready and which need the user", async () => {
  const open = { name: "weather", auth: null, registered: false, credential: "missing" };
  const unsigned = { name: "slack", auth: "oauth", registered: false, credential: "missing" };
  answer("GET /services", json({ services: [open, unsigned] }));
  openQuick();
  expect(await screen.findByText("1 ready")).toBeTruthy();
  expect(screen.getByRole("link", { name: "slack needs you" }).getAttribute("href")).toBe("/applications");
});

test("with every service ready nobody is named", async () => {
  answer("GET /services", json({ services: [{ name: "weather", auth: null, registered: false, credential: "missing" }] }));
  openQuick();
  expect(await screen.findByText("1 ready")).toBeTruthy();
  expect(screen.queryByRole("link")).toBeNull();
});

test("with models the model tile is a picker", () => {
  render(<QuickSettings chat={null} who="amara" models={{ startup: "claude-x", switchable: ["claude-x"], window: 1000 }} onOpen={() => {}} onLock={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "Quick settings" }));
  expect(screen.queryByText("Model")).toBeNull();
});

test("Log out ends the token", async () => {
  answer("POST /api/agent/logout", json({}));
  openQuick();
  fireEvent.click(screen.getByRole("button", { name: "Log out" }));
  await waitFor(() => expect(router.pushed).toEqual(["/"]));
});
