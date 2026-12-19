// Keys render as keyboard elements, alone or in a group.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { Kbd, KbdGroup } from "@/components/ui/kbd";

test("a group of keys holds each key", () => {
  render(
    <KbdGroup>
      <Kbd>Ctrl</Kbd>
      <Kbd>K</Kbd>
    </KbdGroup>,
  );
  const key = screen.getByText("K");
  expect(key.tagName).toBe("KBD");
  expect(key.parentElement?.getAttribute("data-slot")).toBe("kbd-group");
});
