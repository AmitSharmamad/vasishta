"use client";

// The PDF viewer: EmbedPDF's complete viewer (PDFium compiled to WebAssembly)
// around a staged file's proxy URL — toolbar, thumbnails, page navigation,
// zoom, search, text selection — in the app's own colours. The engine's wasm is
// served from this app's bundle and the CDN font fallback is off, so viewing a
// file reaches no other host. Annotation and redaction are hidden: a mark made
// here would live in the viewer only, never in the file the agent edits.
// EmbedPDF reads its config once, so a new URL (a new version of the file)
// remounts the viewer. Client-only — imported through next/dynamic with
// ssr:false.
import { PDFViewer } from "@embedpdf/react-pdf-viewer";

// The bundler hands back the engine's path without an origin, and the file
// proxy's URL has none either; the engine fetches from a blob: worker, where
// only an absolute URL resolves — both are made absolute against the page.
const WASM_PATH = new URL("@embedpdf/snippet/dist/pdfium.wasm", import.meta.url).toString();

// The viewer's colour tokens as the app's own variables (they inherit into
// the viewer's shadow root), so it reads as part of the page.
const THEME = {
  preference: "dark" as const,
  dark: {
    background: {
      app: "var(--inset)",
      surface: "var(--card)",
      surfaceAlt: "var(--secondary)",
      elevated: "var(--popover)",
      input: "var(--field)",
    },
    foreground: {
      primary: "var(--foreground)",
      secondary: "var(--foreground)",
      muted: "var(--muted-foreground)",
      onAccent: "var(--primary-foreground)",
    },
    border: { default: "var(--border)", subtle: "var(--border-muted)" },
    accent: {
      primary: "var(--primary)",
      primaryHover: "var(--primary)",
      primaryActive: "var(--primary)",
      primaryLight: "var(--wash)",
      primaryForeground: "var(--primary-foreground)",
    },
    interactive: { hover: "var(--wash)", active: "var(--wash)", selected: "var(--wash)", focus: "var(--ring)" },
  },
};

export function PdfView({ url }: { url: string }) {
  return (
    <PDFViewer
      key={url}
      className="min-h-0 flex-1"
      config={{
        src: new URL(url, window.location.href).toString(),
        wasmUrl: new URL(WASM_PATH, window.location.href).toString(),
        fontFallback: null,
        theme: THEME,
        disabledCategories: ["annotation", "redaction"],
      }}
    />
  );
}
