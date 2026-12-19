// A Word document opens in the library's page viewer, which says so when the file cannot be read.
import { afterEach, beforeEach, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { DocxView } from "@/components/os/apps/documents/docx-view";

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

test("a document the server does not have says to download it", async () => {
  render(<DocxView url="/api/agent/files/gone.docx" />);
  await screen.findByText("Could not read this document. Download it instead.", undefined, { timeout: 3000 });
});
