"use client";

// Google Drive: a file (PDF, image, video, office file) in Drive's previewer,
// or a folder as Drive's embedded file list — in the side panel. Shows only
// what the viewer may open.
import { Icons } from "@/lib/icons";
import { Doc } from "@/components/chat/render/embeds/doc";
import { Unplayable } from "@/components/chat/render/embeds/frame";
import { parseDriveLink } from "@/components/chat/render/embeds/google-files";

export function GoogleDriveEmbed({
  url,
  title,
}: {
  url: string;
  title?: string;
}) {
  const item = parseDriveLink(url);
  if (!item) return <Unplayable url={url} label="Not a Google Drive link:" />;
  const src = item.folder
    ? `https://drive.google.com/embeddedfolderview?id=${item.id}#list`
    : `https://drive.google.com/file/d/${item.id}/preview`;
  const kind = item.folder ? "Google Drive folder" : "Google Drive file";
  return (
    <Doc
      src={src}
      title={title || kind}
      allow="autoplay; fullscreen"
      kind={kind}
      icon={item.folder ? Icons.Folder : Icons.File}
      open={{ type: "GoogleDrive", props: { url, title } }}
    />
  );
}
