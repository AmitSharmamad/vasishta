// Reading a Google Docs, Sheets, Slides or Drive link: the file's id, or the
// id of its published-to-web copy (`/d/e/2PACX-…`). Each provider file builds
// its own frame from the id; this only reads links.
import { host, webUrl } from "./frame";

export type GoogleFile = { id: string; published: boolean; params: URLSearchParams; hash: string };

const ID = /^[A-Za-z0-9_-]{20,}$/;
const PUBLISHED = /^2PACX-[A-Za-z0-9_-]+$/;

/** docs.google.com/{kind}/d/{id}/… or …/d/e/{published id}/…, with /u/N/ allowed. */
export function parseGoogleFile(raw: string, kind: "document" | "spreadsheets" | "presentation"): GoogleFile | null {
  const url = webUrl(raw);
  if (!url || host(url) !== "docs.google.com") return null;
  const parts = url.pathname.split("/").filter(Boolean);
  const rest = parts[1] === "u" ? [parts[0], ...parts.slice(3)] : parts;
  if (rest[0] !== kind || rest[1] !== "d") return null;
  const published = rest[2] === "e";
  const id = published ? rest[3] : rest[2];
  if (!id || !(published ? PUBLISHED : ID).test(id)) return null;
  return { id, published, params: url.searchParams, hash: url.hash };
}

/** drive.google.com/file/d/{id}, /open?id=, /uc?id=, or a folder. */
export function parseDriveLink(raw: string): { id: string; folder: boolean } | null {
  const url = webUrl(raw);
  if (!url || host(url) !== "drive.google.com") return null;
  const parts = url.pathname.split("/").filter(Boolean);
  const rest = parts[0] === "u" ? parts.slice(2) : parts;
  const folderAt = rest.indexOf("folders");
  if (folderAt !== -1) {
    const id = rest[folderAt + 1];
    return id && ID.test(id) ? { id, folder: true } : null;
  }
  const id = rest[0] === "file" && rest[1] === "d" ? rest[2] : url.searchParams.get("id");
  return id && ID.test(id) ? { id, folder: false } : null;
}
