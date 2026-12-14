// What each app opens, declared once: exported to the agent (bun run apps:export) and,
// from there, the row the server registers into world.apps at boot. A type is a MIME
// type, a bare extension, or a link's host.
export type AppEntry = { name: string; href: string; description: string; opens: string[]; defaultFor: string[] };

export const REGISTRY: AppEntry[] = [
  {
    name: "Gallery",
    href: "/gallery",
    description:
      "Opens a PDF or an image: pages, thumbnails, zoom, search and text selection for a PDF; zoom and pan for an image.",
    opens: ["application/pdf", "pdf", "image/*", "png", "jpg", "jpeg", "gif", "webp", "svg", "bmp"],
    defaultFor: ["pdf", "png", "jpg", "jpeg", "gif", "webp", "svg", "bmp"],
  },
  {
    name: "Spreadsheet",
    href: "/spreadsheet",
    description:
      "Opens a spreadsheet or a table of any size read-only, as the workbook itself: cell styles, merges, number formats, formulas, every sheet as a tab.",
    opens: ["text/csv", "csv", "tsv", "xlsx", "xlsm", "xls", "xlsb", "ods"],
    defaultFor: ["csv", "tsv", "xlsx", "xlsm", "xls", "xlsb", "ods"],
  },
  {
    name: "Documents",
    href: "/documents",
    description: "Opens a Word document read-only, page by page as it prints: styles, tables, pictures, headers and footnotes.",
    opens: ["docx"],
    defaultFor: ["docx"],
  },
  {
    name: "Slides",
    href: "/slides",
    description: "Opens a PowerPoint deck read-only, slide by slide: layouts, pictures, tables and charts.",
    opens: ["pptx"],
    defaultFor: ["pptx"],
  },
  {
    name: "Text Editor",
    href: "/text-editor",
    description:
      "Opens text: markdown formatted with its source a tab away; code, JSON, logs and other text in a read-only editor with highlighting.",
    opens: ["text/*", "md", "txt", "json", "jsonl", "log", "yaml", "yml", "xml", "toml", "py", "js", "ts", "sql", "sh", "html", "css"],
    defaultFor: ["md", "txt", "json", "jsonl", "log", "yaml", "yml", "xml", "toml", "py", "js", "ts", "sql", "sh", "css"],
  },
  {
    name: "Music",
    href: "/music",
    description: "Plays an audio file; the user owns pause and seek.",
    opens: ["audio/*", "mp3", "wav", "ogg", "m4a"],
    defaultFor: ["mp3", "wav", "ogg", "m4a"],
  },
  {
    name: "Videos",
    href: "/videos",
    description: "Plays a video file; the user owns pause and seek.",
    opens: ["video/*", "mp4", "webm", "mov"],
    defaultFor: ["mp4", "webm", "mov"],
  },
  {
    name: "Excalidraw",
    href: "/excalidraw",
    description:
      "A diagram, flowchart, sketch or architecture drawing on an Excalidraw canvas the user can draw on, from a .excalidraw scene file.",
    opens: ["excalidraw"],
    defaultFor: ["excalidraw"],
  },
  {
    name: "Charts",
    href: "/charts",
    description: "A chart drawn by chart.js from a JSON file of chart.js's own configuration (type, data, options), any type chart.js draws; opened with Open with, since Text Editor opens JSON by default.",
    opens: ["application/json", "json"],
    defaultFor: [],
  },
];

/** Where an installed app opens, by its name: a desktop app at its own address, a package's under /apps. */
export function appAddress(name: string): string {
  return REGISTRY.find((entry) => entry.name === name)?.href ?? `/apps/${encodeURIComponent(name)}`;
}
