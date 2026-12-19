// Resizable panels sit in a group with a handle between them.
import { beforeEach, expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";

beforeEach(() => {
  if (globalThis.ResizeObserver === undefined) {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

test("two panels and the handle between them render in their group", () => {
  render(
    <ResizablePanelGroup orientation="horizontal">
      <ResizablePanel>Left</ResizablePanel>
      <ResizableHandle />
      <ResizablePanel>Right</ResizablePanel>
    </ResizablePanelGroup>,
  );
  expect(screen.getByText("Left").closest("[data-slot=resizable-panel-group]")).toBeTruthy();
  expect(screen.getByRole("separator").getAttribute("data-slot")).toBe("resizable-handle");
});
