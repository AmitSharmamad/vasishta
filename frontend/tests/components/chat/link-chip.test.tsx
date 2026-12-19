// A link reads as a chip of its host and a short path, the whole address on hover.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { LinkChip, chipLabel } from "@/components/chat/link-chip";

test("a link's label is its host and at most two parts of its path", () => {
  expect(chipLabel("https://www.github.com")).toBe("github.com");
  expect(chipLabel("https://docs.github.com/en/rest")).toBe("docs.github.com/en/rest");
  expect(chipLabel("https://docs.github.com/en/rest/repos")).toBe("docs.github.com/en/rest/…");
  expect(chipLabel("not a url")).toBe("not a url");
});

test("the chip opens the address in a new tab and names it in full on hover", () => {
  render(<LinkChip href="https://docs.github.com/en/rest/repos" />);
  const link = screen.getByRole("link", { name: "docs.github.com/en/rest/…" });
  expect(link.getAttribute("href")).toBe("https://docs.github.com/en/rest/repos");
  expect(link.getAttribute("target")).toBe("_blank");
  expect(link.getAttribute("title")).toBe("https://docs.github.com/en/rest/repos");
});
