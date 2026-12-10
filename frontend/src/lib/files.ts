// File viewing for chat attachments: what kind of viewer a staged file gets
// and the same-origin URL that serves its bytes, so <img>, the PDF viewer and fetch all ride the sign-in
// cookie.

import type { Attachment } from "./chat-stream";

export type FileKind = "pdf" | "sheet" | "docx" | "pptx" | "image" | "html" | "text" | "audio" | "video" | "diagram" | "board" | "excalidraw" | "package" | "other";

/** Route a staged file to its viewer: content type first, the file extension
 *  as fallback (uploads without a type still land on the right viewer). */
export function kindOf(file: { content_type: string; name: string }): FileKind {
  const type = (file.content_type || "").toLowerCase();
  const ext = file.name.toLowerCase().split(".").pop() ?? "";
  // A .agent package installs; it is opened by the installer, never shown.
  if (ext === "agent") return "package";
  // The native boards go by their name alone: their files are text and JSON.
  if (ext === "mmd" || ext === "mermaid") return "diagram";
  if (ext === "flow") return "board";
  if (ext === "excalidraw") return "excalidraw";
  if (type.includes("pdf") || ext === "pdf") return "pdf";
  if (
    type.includes("spreadsheet") ||
    type.includes("ms-excel") ||
    type === "text/csv" ||
    type === "text/tab-separated-values" ||
    ["xlsx", "xlsm", "xls", "xlsb", "csv", "tsv", "tab", "ods"].includes(ext)
  )
    return "sheet";
  if (type.includes("wordprocessingml.document") || ext === "docx") return "docx";
  if (type.includes("presentationml.presentation") || ext === "pptx") return "pptx";
  if (type.startsWith("image/") || ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp"].includes(ext))
    return "image";
  if (type === "text/html" || ext === "html") return "html";
  if (
    type.startsWith("text/") ||
    type.includes("json") ||
    type.includes("markdown") ||
    [
      "txt", "md", "markdown", "json", "jsonl", "ndjson", "log", "yaml", "yml", "xml", "toml", "ini", "env",
      "py", "js", "mjs", "ts", "tsx", "jsx", "sql", "sh", "bash", "zsh", "html", "css", "go", "rs", "java",
      "rb", "php", "c", "h", "cpp", "diff", "patch", "graphql",
    ].includes(ext)
  )
    return "text";
  if (type.startsWith("audio/") || ["mp3", "wav", "ogg", "m4a"].includes(ext)) return "audio";
  if (type.startsWith("video/") || ["mp4", "webm", "mov"].includes(ext)) return "video";
  return "other";
}

/** The catalog component that shows a file of this kind (render/registry.tsx)
 *  — how a chip, which no agent drew, picks its view in the side panel. */
const VIEWS: Partial<Record<FileKind, string>> = {
  pdf: "Pdf",
  sheet: "Spreadsheet",
  docx: "Docx",
  pptx: "Pptx",
  image: "Image",
  html: "Html",
  text: "TextFile",
  audio: "Audio",
  video: "Video",
  diagram: "Diagram",
  board: "Board",
  excalidraw: "Excalidraw",
  package: "Installer",
};

export function viewOf(file: { content_type: string; name: string }): string | null {
  return VIEWS[kindOf(file)] ?? null;
}

/** The proxy URL serving one kept file's bytes — the agent's server names a
 *  file by the last segment of its `staged_file` path (`/files/<name>`). Same-origin, so
 *  viewers and fetch ride the session cookie. */
export function fileUrl(file: Attachment): string {
  const name = file.staged_file.slice(file.staged_file.lastIndexOf("/") + 1);
  return `/api/agent/files/${encodeURIComponent(name)}`;
}

/** 412 → "412 B", 2_150 → "2.1 KB", 10_436_000 → "10.0 MB" — the composer chips read the same. */
export function sizeOf(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return bytes >= 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${bytes} B`;
}
