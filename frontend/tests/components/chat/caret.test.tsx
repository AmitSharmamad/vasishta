// The caret at the end of a still-arriving block is a bar hidden from screen readers.
import { expect, test } from "bun:test";
import { render } from "@testing-library/react";
import { Caret } from "@/components/chat/caret";

test("the caret is one hidden bar", () => {
  const { container } = render(<Caret />);
  const bar = container.querySelector("span");
  expect(bar?.getAttribute("aria-hidden")).toBe("true");
  expect(bar?.className).toContain("caret-block");
});
