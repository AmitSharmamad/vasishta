// A skeleton is a breathing placeholder that keeps the props it is given.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { Skeleton } from "@/components/ui/skeleton";

test("a skeleton keeps its class and props", () => {
  render(<Skeleton data-testid="bar" className="h-3" />);
  const bar = screen.getByTestId("bar");
  expect(bar.className).toContain("placeholder-breathe");
  expect(bar.className).toContain("h-3");
});
