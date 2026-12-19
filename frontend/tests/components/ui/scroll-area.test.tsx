// A scroll area holds its content in a viewport, with a scroll bar that can lie either way.
import { beforeEach, expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";

beforeEach(() => {
  if (globalThis.ResizeObserver === undefined) {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

test("the content sits inside the viewport", () => {
  render(
    <ScrollArea type="always">
      <p>Long text</p>
      <ScrollBar orientation="horizontal" />
    </ScrollArea>,
  );
  const viewport = screen.getByText("Long text").closest("[data-slot=scroll-area-viewport]");
  expect(viewport?.closest("[data-slot=scroll-area]")).toBeTruthy();
  const bars = document.querySelectorAll("[data-slot=scroll-area-scrollbar]");
  const orientations = Array.from(bars, (bar) => bar.getAttribute("data-orientation"));
  expect(orientations).toContain("vertical");
  expect(orientations).toContain("horizontal");
});
