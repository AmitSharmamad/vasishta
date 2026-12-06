"use client";

// Vimeo: public and unlisted videos, played with do-not-track on.
import { host, Unplayable, webUrl } from "@/components/chat/render/embeds/frame";
import { Doc } from "@/components/chat/render/embeds/doc";

const HOSTS = new Set(["vimeo.com", "player.vimeo.com"]);
const ID = /^\d{6,12}$/;
const HASH = /^[a-f0-9]{8,12}$/;
const ALLOW = "autoplay; fullscreen; picture-in-picture";

export function parseVimeo(raw: string): { id: string; hash?: string } | null {
  const url = webUrl(raw);
  if (!url || !HOSTS.has(host(url))) return null;
  // vimeo.com/{id}, /video/{id}, /channels/x/{id}, /groups/x/videos/{id};
  // an unlisted video carries its hash as the next segment or `h=`.
  const parts = url.pathname.split("/").filter(Boolean);
  const at = parts.findIndex((p) => ID.test(p));
  if (at === -1) return null;
  const id = parts[at]!;
  const hash = [parts[at + 1], url.searchParams.get("h")].find((x) => x && HASH.test(x));
  return hash ? { id, hash } : { id };
}

export function VimeoEmbed({ url, title }: { url: string; title?: string }) {
  const video = parseVimeo(url);
  if (!video) return <Unplayable url={url} label="Not a Vimeo link:" />;
  const params = new URLSearchParams({ dnt: "1" });
  if (video.hash) params.set("h", video.hash);
  const src = `https://player.vimeo.com/video/${video.id}?${params}`;
  return <Doc src={src} title={title || "Vimeo video"} allow={ALLOW} kind="Vimeo" shape="video" open={{ type: "Vimeo", props: { url, title } }} />;
}
