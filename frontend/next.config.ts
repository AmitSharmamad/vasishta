import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Dev-only: Next refuses /_next/* from any host but its own, and a tunnel
  // (ngrok, for the phone) is another host — without this the page arrives
  // but never hydrates, so sign-in silently does nothing.
  // The phone on the same Wi-Fi reaches the dev server by the Mac's LAN
  // address, another host too.
  // Dev-only: the Next badge sits bottom right, clear of the page header and
  // the stage's close button in the top-right corner.
  devIndicators: { position: "bottom-right" },
  allowedDevOrigins: ["*.ngrok-free.app", "*.ngrok.app", "*.ngrok.dev", "192.168.*.*", "10.*.*.*", "*.local"],
  // The agent's server behind this one: the browser's cookie goes out and the
  // server's Set-Cookie comes back, streams as they come. An /api/agent/* call
  // without a handler of its own falls through last (`fallback`), so every
  // handler under app/api/agent/, dynamic ones too, is tried before it.
  async rewrites() {
    const agent = process.env.VASISHTA_AGENT_URL ?? "http://127.0.0.1:8000";
    return {
      beforeFiles: [],
      afterFiles: [],
      fallback: [{ source: "/api/agent/:path*", destination: `${agent}/:path*` }],
    };
  },
};

export default nextConfig;
