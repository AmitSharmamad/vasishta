"use client";

// Google Sheets: a spreadsheet from its docs.google.com link, opened on the
// tab the link names (`gid`), as Google's read-only preview — or its
// published-to-web page — in the side panel. Shows only what the viewer may open.
import { Icons } from "@/lib/icons";
import { Doc } from "@/components/chat/render/embeds/doc";
import { Unplayable } from "@/components/chat/render/embeds/frame";
import { parseGoogleFile } from "@/components/chat/render/embeds/google-files";

const GID = /^\d+$/;

export function GoogleSheetEmbed({
  url,
  title,
}: {
  url: string;
  title?: string;
}) {
  const file = parseGoogleFile(url, "spreadsheets");
  if (!file) return <Unplayable url={url} label="Not a Google Sheets link:" />;
  const gid = [file.params.get("gid"), /gid=(\d+)/.exec(file.hash)?.[1]].find(
    (g) => g && GID.test(g),
  );
  const params = new URLSearchParams(
    file.published ? { widget: "true", headers: "false" } : {},
  );
  if (gid) params.set("gid", gid);
  const src = file.published
    ? `https://docs.google.com/spreadsheets/d/e/${file.id}/pubhtml?${params}`
    : `https://docs.google.com/spreadsheets/d/${file.id}/preview${gid ? `?${params}` : ""}`;
  const kind = "Google Sheet";
  return (
    <Doc
      src={src}
      title={title || kind}
      allow="fullscreen"
      kind={kind}
      icon={Icons.FileSheet}
      open={{ type: "GoogleSheet", props: { url, title } }}
    />
  );
}
