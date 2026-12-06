"use client";

// Google Docs: a document from its docs.google.com link, as Google's read-only
// preview — or its published-to-web page — in the side panel. Shows only what
// the viewer may open.
import { Icons } from "@/lib/icons";
import { Doc } from "@/components/chat/render/embeds/doc";
import { Unplayable } from "@/components/chat/render/embeds/frame";
import { parseGoogleFile } from "@/components/chat/render/embeds/google-files";

export function GoogleDocEmbed({
  url,
  title,
}: {
  url: string;
  title?: string;
}) {
  const file = parseGoogleFile(url, "document");
  if (!file) return <Unplayable url={url} label="Not a Google Docs link:" />;
  const src = file.published
    ? `https://docs.google.com/document/d/e/${file.id}/pub?embedded=true`
    : `https://docs.google.com/document/d/${file.id}/preview`;
  const kind = "Google Doc";
  return (
    <Doc
      src={src}
      title={title || kind}
      allow="fullscreen"
      kind={kind}
      icon={Icons.FileText}
      open={{ type: "GoogleDoc", props: { url, title } }}
    />
  );
}
