"use client";

// Google Slides: a presentation from its docs.google.com link, in Google's
// slide player — or its published-to-web player — in the side panel. Shows
// only what the viewer may open.
import { Icons } from "@/lib/icons";
import { Doc } from "@/components/chat/render/embeds/doc";
import { Unplayable } from "@/components/chat/render/embeds/frame";
import { parseGoogleFile } from "@/components/chat/render/embeds/google-files";

export function GoogleSlidesEmbed({
  url,
  title,
}: {
  url: string;
  title?: string;
}) {
  const file = parseGoogleFile(url, "presentation");
  if (!file) return <Unplayable url={url} label="Not a Google Slides link:" />;
  const src = `https://docs.google.com/presentation/d/${file.published ? "e/" : ""}${file.id}/embed?start=false&loop=false`;
  const kind = "Google Slides";
  return (
    <Doc
      src={src}
      title={title || kind}
      allow="fullscreen"
      kind={kind}
      icon={Icons.File}
      open={{ type: "GoogleSlides", props: { url, title } }}
    />
  );
}
