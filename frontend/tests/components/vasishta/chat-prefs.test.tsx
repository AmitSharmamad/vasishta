// The chat's preferences switch thinking, tool calls and the agent view, and the preview follows.
import { afterEach, expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { ChatPrefs } from "@/components/vasishta/chat-prefs";
import { PREF_DEFAULTS, readPrefs, setPref } from "@/lib/prefs";

afterEach(() => {
  setPref("showThinking", PREF_DEFAULTS.showThinking);
  setPref("showTools", PREF_DEFAULTS.showTools);
  setPref("view", PREF_DEFAULTS.view);
});

/** The settings row a switch's label stands in, which lights its part when pointed at. */
function row(label: string): HTMLElement {
  const found = screen.getByText(label, { selector: "label" }).closest("div")?.parentElement;
  if (!found) throw new Error(`no row for ${label}`);
  return found;
}

test("each switch sets its preference", () => {
  render(<ChatPrefs />);
  fireEvent.click(screen.getByRole("switch", { name: "Thinking" }));
  fireEvent.click(screen.getByRole("switch", { name: "Tool calls" }));
  fireEvent.click(screen.getByRole("switch", { name: "Agent view" }));
  const prefs = readPrefs();
  expect(prefs.showThinking).toBe(false);
  expect(prefs.showTools).toBe(false);
  expect(prefs.view).toBe("agent");
});

test("the desktop switch is on and cannot be turned off", () => {
  render(<ChatPrefs />);
  const desktop = screen.getByRole("switch", { name: "Desktop" });
  expect(desktop.getAttribute("aria-checked")).toBe("true");
  expect(desktop.hasAttribute("disabled")).toBe(true);
});

test("the preview shows a call in words, or raw in the agent view", () => {
  render(<ChatPrefs />);
  expect(screen.getByText("Refunded a charge on")).toBeDefined();
  fireEvent.click(screen.getByRole("switch", { name: "Agent view" }));
  expect(screen.getByText("stripe.post_refunds")).toBeDefined();
});

test("pointing at a switch whose part is hidden shows where it would be", () => {
  setPref("showThinking", false);
  render(<ChatPrefs />);
  expect(screen.queryByText(/Thought for 2s/)).toBeNull();
  fireEvent.mouseEnter(row("Thinking"));
  expect(screen.getByText("Hidden in your chats")).toBeDefined();
  fireEvent.mouseLeave(row("Thinking"));
  expect(screen.queryByText("Hidden in your chats")).toBeNull();
  fireEvent.mouseEnter(row("Desktop"));
  expect(screen.queryByText("Hidden in your chats")).toBeNull();
});

test("pointing at a shown part lights it", () => {
  render(<ChatPrefs />);
  fireEvent.focus(screen.getByRole("switch", { name: "Thinking" }));
  expect(screen.getByText(/Thought for 2s/).parentElement?.className).toContain("bg-wash");
});
