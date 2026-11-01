// What each app opens, declared once: exported to the agent (bun run apps:export) and,
// from there, the row the server registers into world.apps at boot. A type is a MIME
// type, a bare extension, or a link's host.
export type AppEntry = { name: string; href: string; description: string; opens: string[]; defaultFor: string[] };

export const REGISTRY: AppEntry[] = [
  {
    name: "Preview",
    href: "/preview",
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
    name: "YouTube",
    href: "/youtube",
    description: "Plays a YouTube video, music or song from its link.",
    opens: ["youtube.com", "youtu.be"],
    defaultFor: ["youtube.com", "youtu.be"],
  },
  {
    name: "Maps",
    href: "/maps",
    description: "A Google map: a place searched and pinned, a route between two points, or a point centered.",
    opens: ["maps.google.com", "google.com/maps"],
    defaultFor: ["maps.google.com", "google.com/maps"],
  },
];
