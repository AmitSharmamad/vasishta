"use client";

// Google Maps: a search or place, a route between two places, or a plain view
// around a point. Google runs the search and draws the pins inside its own
// frame, so the agent hands over words, not coordinates it looked up. The
// model's text only ever lands in query parameters on a fixed Google host.
//
// With NEXT_PUBLIC_GOOGLE_MAPS_EMBED_KEY set this uses the Maps Embed API;
// without it, the keyless `output=embed` map — no key, but unofficial.

import { Doc } from "@/components/chat/render/embeds/doc";

type Travel = "driving" | "walking" | "bicycling" | "transit";

export type GoogleMapProps = {
  query?: string;
  origin?: string;
  destination?: string;
  travel?: Travel;
  center?: { lat: number; lng: number };
  zoom?: number;
  satellite?: boolean;
  title?: string;
};

const KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_EMBED_KEY ?? "";
const ALLOW = "fullscreen";
// The keyless map's travel flags; driving is its default.
const DIRFLG: Record<Travel, string | null> = { driving: null, walking: "w", bicycling: "b", transit: "r" };

function embedApiSrc(p: GoogleMapProps): string | null {
  const params = new URLSearchParams({ key: KEY });
  if (p.satellite) params.set("maptype", "satellite");
  if (p.zoom) params.set("zoom", String(p.zoom));
  if (p.origin && p.destination) {
    params.set("origin", p.origin);
    params.set("destination", p.destination);
    params.set("mode", p.travel ?? "driving");
    params.delete("zoom");
    return `https://www.google.com/maps/embed/v1/directions?${params}`;
  }
  if (p.query) {
    params.set("q", p.query);
    if (p.center) params.set("center", `${p.center.lat},${p.center.lng}`);
    return `https://www.google.com/maps/embed/v1/search?${params}`;
  }
  if (p.center) {
    params.set("center", `${p.center.lat},${p.center.lng}`);
    return `https://www.google.com/maps/embed/v1/view?${params}`;
  }
  return null;
}

function keylessSrc(p: GoogleMapProps): string | null {
  const params = new URLSearchParams();
  if (p.origin && p.destination) {
    params.set("saddr", p.origin);
    params.set("daddr", p.destination);
    const flag = DIRFLG[p.travel ?? "driving"];
    if (flag) params.set("dirflg", flag);
  } else if (p.query) {
    params.set("q", p.query);
    if (p.center) params.set("sll", `${p.center.lat},${p.center.lng}`);
  } else if (p.center) {
    params.set("ll", `${p.center.lat},${p.center.lng}`);
  } else {
    return null;
  }
  if (p.zoom) params.set("z", String(p.zoom));
  if (p.satellite) params.set("t", "k");
  params.set("output", "embed");
  return `https://maps.google.com/maps?${params}`;
}

export function GoogleMapEmbed(props: GoogleMapProps) {
  const src = KEY ? embedApiSrc(props) : keylessSrc(props);
  if (!src) return <p className="text-sm text-muted-foreground">No place, route or point to map.</p>;
  const title = props.title || props.query || (props.destination ? `Route to ${props.destination}` : "Google map");
  return <Doc src={src} title={title} allow={ALLOW} kind={props.destination ? "Route" : "Google Maps"} open={{ type: "GoogleMap", props }} />;
}
