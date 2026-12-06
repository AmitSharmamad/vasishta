"use client";

// YouTube: watch, youtu.be, shorts, embed and live links, played through the
// privacy-enhanced (nocookie) player.
import { host, Unplayable, webUrl } from "@/components/chat/render/embeds/frame";
import { Doc } from "@/components/chat/render/embeds/doc";

const HOSTS = new Set(["youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com", "youtu.be"]);
const ID = /^[A-Za-z0-9_-]{11}$/;
const ALLOW = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";

/** "90", "1m30s", "1h2m3s" → seconds; undefined for anything else. */
function seconds(text: string | null): number | undefined {
  if (!text) return undefined;
  if (/^\d+$/.test(text)) return Number(text);
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(text);
  if (!m || !m[0]) return undefined;
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
}

export function parseYouTube(raw: string): { id: string; start?: number } | null {
  const url = webUrl(raw);
  if (!url) return null;
  const h = host(url);
  if (!HOSTS.has(h)) return null;
  const parts = url.pathname.split("/").filter(Boolean);
  const id =
    h === "youtu.be"
      ? parts[0]
      : parts[0] === "watch"
        ? url.searchParams.get("v")
        : ["shorts", "embed", "live", "v"].includes(parts[0] ?? "")
          ? parts[1]
          : null;
  if (!id || !ID.test(id)) return null;
  const start = seconds(url.searchParams.get("t") ?? url.searchParams.get("start"));
  return start ? { id, start } : { id };
}

export function YouTubeEmbed({ url, title, start }: { url: string; title?: string; start?: number }) {
  const video = parseYouTube(url);
  if (!video) return <Unplayable url={url} label="Not a YouTube link:" />;
  const params = new URLSearchParams({ rel: "0" });
  const at = start ?? video.start;
  if (at) params.set("start", String(at));
  const src = `https://www.youtube-nocookie.com/embed/${video.id}?${params}`;
  return <Doc src={src} title={title || "YouTube video"} allow={ALLOW} kind="YouTube" shape="video" open={{ type: "YouTube", props: { url, title, start } }} />;
}
