// A badge is a span in its variant, or wears its child's element when asked.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { Badge, badgeVariants } from "@/components/ui/badge";

test("a badge says its variant", () => {
  render(<Badge variant="secondary">Beta</Badge>);
  const badge = screen.getByText("Beta");
  expect(badge.tagName).toBe("SPAN");
  expect(badge.getAttribute("data-variant")).toBe("secondary");
});

test("a badge asked to be its child becomes the link", () => {
  render(
    <Badge asChild>
      <a href="/docs">Docs</a>
    </Badge>,
  );
  const link = screen.getByRole("link", { name: "Docs" });
  expect(link.getAttribute("data-variant")).toBe("default");
});

test("the variants give a class list", () => {
  expect(badgeVariants({ variant: "default" })).toContain("rounded-full");
});
