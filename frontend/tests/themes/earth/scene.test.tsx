// The desktop in Earth: stepping back and home again leaves every window as it was, and no other
// theme has any of it.
import "@/components/os/apps";
import { afterEach, beforeEach, expect, test } from "bun:test";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { gathered } from "@/atty/gather";
import { PREF_DEFAULTS, setPref } from "@/lib/prefs";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Desktop } from "@/components/os/desktop";
import type { LookName } from "@/themes";
import { answer, json } from "../../fetch";

class QuietSocket {
  static OPEN = 1;
  readyState = 0;
  onclose: ((event: { code: number }) => void) | null = null;
  send() {}
  close() {
    this.onclose?.({ code: 1000 });
  }
}

const realSocket = globalThis.WebSocket;
const CHATS = [{ id: "abc", name: "Tea plans", at: new Date().toISOString(), started: new Date().toISOString() }];

beforeEach(() => {
  globalThis.WebSocket = QuietSocket as unknown as typeof WebSocket;
  document.documentElement.dataset.motion = "reduce";
});

afterEach(() => {
  globalThis.WebSocket = realSocket;
  delete document.documentElement.dataset.motion;
  sessionStorage.clear();
  act(() => setPref("theme", PREF_DEFAULTS.theme));
});

function renderIn(look: LookName) {
  setPref("theme", { ...PREF_DEFAULTS.theme, look, wallpaper: "rings" });
  answer("GET /api/agent/me", json({ name: "amara", username: "amara" }));
  answer("GET /api/agent/chats?limit=100", json({ count: 1, total: 1, offset: 0, chats: CHATS }));
  answer("GET /api/agent/services", json([{ name: "slack", gate: "open", shareable: false }]));
  answer("GET /api/agent/journey", json({ chats: CHATS, memories: [], seen: [], links: [], cited: [{ chat: "abc", service: "slack", key: "GET /channels" }] }));
  render(
    <TooltipProvider>
      <Desktop chat={null} chats={CHATS} unread={0} models={null} prompt={null} />
    </TooltipProvider>,
  );
}

const steppedBack = () => document.querySelector("[data-os-apart]") !== null;
const press = (init: KeyboardEventInit) => act(() => void window.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init })));
const stepBack = async () => {
  fireEvent.click(await screen.findByRole("button", { name: "Universe" }));
  await waitFor(() => expect(steppedBack()).toBe(true));
};

test("another theme has no scene, no button for it, and its keys do nothing", () => {
  renderIn("vasishta");
  expect(document.querySelector("[data-earth-sky]")).toBeNull();
  expect(screen.queryByRole("button", { name: "Universe" })).toBeNull();
  press({ code: "Minus", altKey: true });
  expect(steppedBack()).toBe(false);
  expect(gathered(["chat#abc"])).toBeNull();
});

test("Escape comes home from the universe, with nothing left on the desktop", async () => {
  renderIn("earth");
  await stepBack();
  press({ key: "Escape" });
  await waitFor(() => expect(steppedBack()).toBe(false));
  for (const at of document.querySelectorAll<HTMLElement>("[data-os-window], [data-os-ground]")) {
    expect([at.style.transform, at.style.opacity, at.style.pointerEvents, at.style.getPropertyValue("--earth-order")]).toEqual(["", "", "", ""]);
  }
});

test("the bar has the four views, the desktop first, and marks the one you are in", async () => {
  renderIn("earth");
  const views = within(await screen.findByRole("navigation", { name: "Views" }));
  const names = () => views.getAllByRole("button").map((one) => one.getAttribute("aria-label"));
  const current = () => views.getAllByRole("button").find((one) => one.getAttribute("aria-current"))?.getAttribute("aria-label");
  expect(names()).toEqual(["Desktop", "House", "Universe", "Timeline"]);
  expect(current()).toBe("Desktop");
  fireEvent.click(views.getByRole("button", { name: "Timeline" }));
  expect(current()).toBe("Timeline");
  fireEvent.click(views.getByRole("button", { name: "Desktop" }));
  await waitFor(() => expect(steppedBack()).toBe(false));
});

test("a service gone into shows the chats that used it and what they called", async () => {
  renderIn("earth");
  await stepBack();
  fireEvent.click(await screen.findByRole("button", { name: /slack/, hidden: true }));
  expect(await screen.findByText("GET /channels")).not.toBeNull();
});

test("the timeline has the chat under its day, and typing finds it by name", async () => {
  renderIn("earth");
  await stepBack();
  fireEvent.click(screen.getByRole("button", { name: "Timeline" }));
  expect(screen.getByRole("button", { name: /Tea plans/, hidden: true })).not.toBeNull();
  fireEvent.change(screen.getByRole("textbox", { name: "Find in your work", hidden: true }), { target: { value: "coffee" } });
  expect(screen.getByText("Nothing has that name.")).not.toBeNull();
});

test("what the agent gathers is offered, and the view moves only when it is taken", async () => {
  renderIn("earth");
  await screen.findByRole("button", { name: "Universe" });
  let names: string[] | null = null;
  act(() => {
    names = gathered(["chat#abc", "chat#gone"]);
  });
  expect(names!).toEqual(["Tea plans"]);
  expect(steppedBack()).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "1 thing brought together" }));
  await waitFor(() => expect(steppedBack()).toBe(true));
});

test("where the house cannot be drawn, its button says so and you stay at the desktop", async () => {
  renderIn("earth");
  const views = within(await screen.findByRole("navigation", { name: "Views" }));
  fireEvent.click(views.getByRole("button", { name: "House" }));
  const opening = () => views.getByRole("button", { name: "House" }).querySelector(".working") !== null;
  expect(opening()).toBe(true);
  await waitFor(() => expect(opening()).toBe(false));
  expect(steppedBack()).toBe(false);
  expect(views.getByRole("button", { name: "Desktop" }).getAttribute("aria-current")).toBe("page");
});
