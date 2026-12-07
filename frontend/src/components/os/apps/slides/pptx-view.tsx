"use client";

// A PowerPoint deck's view: its slides as pages (documents/pages.tsx), each
// whole in the window.
// Client-only, imported through next/dynamic with ssr:false.
import { PptxScrollViewer } from "@silurus/ooxml/pptx";
import { Pages, type Open } from "../documents/pages";

const open: Open = (box, onPage) => {
  const viewer = new PptxScrollViewer(box, { enableTextSelection: true, onVisibleSlideChange: onPage });
  return { viewer, fit: () => viewer.fitPage(), goTo: (index) => viewer.scrollToSlide(index) };
};

export const PptxView = ({ url }: { url: string }) => <Pages url={url} open={open} what="deck" page="slide" />;
