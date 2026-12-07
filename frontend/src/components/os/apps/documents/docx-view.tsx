"use client";

// A Word document's view: its pages (pages.tsx), the first ones shown while
// the rest of a long document is still being laid out. Client-only, imported
// through next/dynamic with ssr:false.
import { DocxScrollViewer } from "@silurus/ooxml/docx";
import { Pages, type Open } from "./pages";

const open: Open = (box, onPage) => {
  const viewer = new DocxScrollViewer(box, { enableTextSelection: true, progressiveLayout: true, onVisiblePageChange: onPage });
  return { viewer, fit: () => viewer.fitWidth(), goTo: (index) => viewer.scrollToPage(index) };
};

export const DocxView = ({ url }: { url: string }) => <Pages url={url} open={open} what="document" page="page" />;
