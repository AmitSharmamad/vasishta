// The gate shows as its word with a dot, or as its glyph alone with the word for a screen reader.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { GateBadge } from "@/components/vasishta/gate-badge";

test("labelled, the gate says its word", () => {
  render(<GateBadge gate="ready" />);
  expect(screen.getByText("Connected")).toBeDefined();
});

test("dot only, the glyph shows and the word is for a screen reader", () => {
  const { container } = render(<GateBadge gate="authenticate" label={false} className="x" />);
  expect(container.textContent).toBe("◐Sign-in needed");
  expect(screen.getByText("Sign-in needed").className).toBe("sr-only");
  expect(container.firstElementChild?.className).toContain("x");
});

test("an unknown gate reads as not connected", () => {
  render(<GateBadge gate="mystery" />);
  expect(screen.getByText("Not connected")).toBeDefined();
});
