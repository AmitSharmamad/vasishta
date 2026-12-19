// A PowerPoint deck opens in the library's slide viewer, which says so when the file cannot be read.
import { afterEach, beforeEach, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { PptxView } from "@/components/os/apps/slides/pptx-view";

const existing = globalThis.ResizeObserver;

beforeEach(() => {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterEach(() => {
  globalThis.ResizeObserver = existing;
});

test("a deck the server does not have says to download it", async () => {
  render(<PptxView url="/api/agent/files/gone.pptx" />);
  await screen.findByText("Could not read this deck. Download it instead.", undefined, { timeout: 3000 });
});
