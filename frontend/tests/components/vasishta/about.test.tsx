// About Vasishta shows the version and facts, as a page and as a modal that reads them, and the makers' own modal.
import { afterEach, expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { About, AboutDialog, MAKERS, MakersDialog } from "@/components/vasishta/about";
import type { AboutFacts } from "@/lib/about";
import { PREF_DEFAULTS, setPref } from "@/lib/prefs";
import { answer, asked, json } from "../../fetch";

afterEach(() => {
  setPref("theme", { ...PREF_DEFAULTS.theme });
});

const facts: AboutFacts = { version: "0.4.0", agent: "0.9", model: "claude", interface: "Next 16" };

function fact(label: string): string {
  const term = screen.getByText(label, { selector: "dt" });
  return term.nextElementSibling?.textContent ?? "";
}

test("the page shows the version, the facts and the look worn here", () => {
  setPref("theme", { ...PREF_DEFAULTS.theme, mode: "light" });
  render(<About facts={facts} />);
  expect(screen.getByText("Version 0.4.0")).toBeDefined();
  expect(fact("Agent")).toBe("0.9");
  expect(fact("Model")).toBe("claude");
  expect(fact("Interface")).toBe("Next 16");
  expect(fact("Appearance")).toBe("Light");
});

test("an agent out of reach says so, and no model leaves its row out", () => {
  render(<About facts={{ ...facts, agent: null, model: null }} />);
  expect(fact("Agent")).toBe("Not reachable");
  expect(screen.queryByText("Model", { selector: "dt" })).toBeNull();
});

test("the page lists every maker with their links", () => {
  render(<About facts={facts} />);
  for (const maker of MAKERS) expect(screen.getByText(maker.name)).toBeDefined();
  expect(screen.getByRole("link", { name: "Sergi Font: Portfolio (opens in a new tab)" }).getAttribute("href")).toBe("https://sergidesign.com");
  expect(screen.getByText("Senior Product Designer · Amsterdam")).toBeDefined();
});

test("the modal reads the facts as it opens and offers the makers", async () => {
  answer("GET /api/about", json(facts));
  let makers = 0;
  render(<AboutDialog open onOpenChange={() => {}} onMakers={() => makers++} />);
  expect(await screen.findByText("Version 0.4.0")).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Meet the makers" }));
  expect(makers).toBe(1);
});

test("a closed modal reads nothing", () => {
  render(<AboutDialog open={false} onOpenChange={() => {}} onMakers={() => {}} />);
  expect(asked).toEqual([]);
});

test("the makers' modal goes back to About", () => {
  let back = 0;
  render(<MakersDialog open onOpenChange={() => {}} onBack={() => back++} />);
  expect(screen.getByRole("heading", { name: "The makers" })).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Back to About Vasishta" }));
  expect(back).toBe(1);
});
