// The web app manifest: what a phone needs to put Vasishta on its home screen
// and open it full-screen, without the browser's bars — a new chat first.
import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Vasishta",
    short_name: "Vasishta",
    description: "Vasishta, on the web.",
    start_url: "/chat/new",
    display: "standalone",
    background_color: "#121317",
    theme_color: "#121317",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
