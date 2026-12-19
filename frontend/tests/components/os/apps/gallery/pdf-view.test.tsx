// A PDF opens in EmbedPDF's viewer at an absolute address, with annotation and redaction hidden and no font from another host.
import { expect, test } from "bun:test";
import { render } from "@testing-library/react";
import { PdfView } from "@/components/os/apps/gallery/pdf-view";

/** The configuration EmbedPDF's own element was handed. */
type Viewer = HTMLElement & { _config: { src: string; fontFallback: unknown; disabledCategories: string[]; theme: { preference: string } } };

test("the viewer gets the file's absolute address and the app's own settings", () => {
  const { container } = render(<PdfView url="/api/agent/files/a.pdf" />);
  const viewer = container.querySelector("embedpdf-container") as Viewer;
  expect(viewer._config.src).toBe("http://localhost:3000/api/agent/files/a.pdf");
  expect(viewer._config.fontFallback).toBeNull();
  expect(viewer._config.disabledCategories).toEqual(["annotation", "redaction"]);
  expect(viewer._config.theme.preference).toBe("dark");
});
