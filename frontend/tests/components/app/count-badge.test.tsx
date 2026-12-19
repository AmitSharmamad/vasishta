// A count reads whole below a thousand and shortened to thousands above it.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { CountBadge } from "@/components/app/count-badge";

test("a small count is shown as it is", () => {
  render(<CountBadge value={42} />);
  expect(screen.getByText("42")).toBeTruthy();
});

test("a count over a thousand reads in thousands, without a trailing .0", () => {
  render(
    <>
      <CountBadge value={1500} />
      <CountBadge value={2000} active />
    </>,
  );
  expect(screen.getByText("1.5k")).toBeTruthy();
  expect(screen.getByText("2k").className).toContain("text-foreground");
});
