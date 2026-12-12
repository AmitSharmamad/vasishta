"use client";

// How each view draws: the chat's own components for every type the side
// panel (render/panel.tsx) and the desktop's windows open by name: the file
// components that open the side viewer.
import type { ComponentType, ReactNode } from "react";
import { AudioFile, DocxFile, ExcalidrawFile, HtmlFile, ImageFile, PdfFile, PptxFile, SpreadsheetFile, TextFile, VideoFile } from "./files";

/** A view drawn from the props its opener gave, read as the component takes them. */
function view<P extends object>(Component: ComponentType<P>): (props: Record<string, unknown>) => ReactNode {
  return function draw(props) {
    return <Component {...(props as P)} />;
  };
}

export const registry: Record<string, (props: Record<string, unknown>) => ReactNode> = {
  Pdf: view(PdfFile),
  Spreadsheet: view(SpreadsheetFile),
  Docx: view(DocxFile),
  Pptx: view(PptxFile),
  Image: view(ImageFile),
  TextFile: view(TextFile),
  Html: view(HtmlFile),
  Excalidraw: view(ExcalidrawFile),
  Audio: view(AudioFile),
  Video: view(VideoFile),
};
