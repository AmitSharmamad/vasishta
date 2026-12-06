"use client";

// Spotify: a track, album, playlist, episode, show or artist from its
// open.spotify.com link or spotify: URI, as Spotify's fixed-height card.
import { host, Unplayable, webUrl } from "@/components/chat/render/embeds/frame";
import { Doc } from "@/components/chat/render/embeds/doc";

const KINDS = ["track", "album", "playlist", "episode", "show", "artist"] as const;
type Kind = (typeof KINDS)[number];
const ID = /^[A-Za-z0-9]{22}$/;
const ALLOW = "autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture";

export function parseSpotify(raw: string): { kind: Kind; id: string } | null {
  const uri = /^spotify:([a-z]+):([A-Za-z0-9]{22})$/.exec(raw.trim());
  if (uri) {
    const kind = KINDS.find((k) => k === uri[1]);
    return kind ? { kind, id: uri[2]! } : null;
  }
  const url = webUrl(raw);
  if (!url || host(url) !== "open.spotify.com") return null;
  const parts = url.pathname.split("/").filter(Boolean);
  const rest = parts[0]?.startsWith("intl-") ? parts.slice(1) : parts;
  const kind = KINDS.find((k) => k === (rest[0] === "embed" ? rest[1] : rest[0]));
  const id = rest[0] === "embed" ? rest[2] : rest[1];
  if (!kind || !id || !ID.test(id)) return null;
  return { kind, id };
}

export function SpotifyEmbed({ url, title }: { url: string; title?: string }) {
  const item = parseSpotify(url);
  if (!item) return <Unplayable url={url} label="Not a Spotify link:" />;
  // A compact card for a single track or episode, the tall one for a collection.
  const height = item.kind === "track" || item.kind === "episode" ? 152 : 352;
  const src = `https://open.spotify.com/embed/${item.kind}/${item.id}`;
  return <Doc src={src} title={title || `Spotify ${item.kind}`} allow={ALLOW} kind="Spotify" shape={height} open={{ type: "Spotify", props: { url, title } }} />;
}
