import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import "./globals.css";
import { COOKIE } from "@/lib/agent";
import { Shell } from "@/components/vasishta/shell";
import { Shortcuts } from "@/components/vasishta/shortcuts";
import { Toaster } from "@/components/ui/sonner";
import { HandOffLayer } from "@/components/hand-off";
import { TooltipProvider } from "@/components/ui/tooltip";
import { DesktopDoor } from "@/components/os/desktop-door";
import { Appearance } from "@/lib/appearance";
import { MODE_COOKIE, MOTION_COOKIE, THEME_COOKIE } from "@/lib/appearance-keys";
import { JarvisHud } from "@/components/vasishta/jarvis-hud";

// The system's own faces, as the desktop has them: its sans for the
// interface and the agent's answers, its mono for code and data. Nothing is
// loaded; globals.css names the stacks by role (--font-stack, --font-mono).

export const metadata: Metadata = {
  title: "Vasishta",
  description: "Vasishta, on the web.",
  // Added to an iPhone's home screen it opens full-screen, the status bar
  // over the page's own ground (the header pads itself below it).
  appleWebApp: { title: "Vasishta", statusBarStyle: "black-translucent" },
};

// The Next defaults (device-width, initial-scale 1) plus interactiveWidget:
// on a phone the soft keyboard shrinks the viewport (and dvh) instead of
// overlaying it, so the chat composer — pinned to the dynamic-viewport bottom —
// rides above the keyboard while you type. Harmless on pages without an input.
// viewportFit cover lets the page run under the notch and the home indicator;
// the header, the rail and the composer pad themselves by the safe area.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  interactiveWidget: "resizes-content",
  viewportFit: "cover",
  themeColor: "#121317",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // The rail is for a signed-in user; the cookie is httpOnly, so this server
  // reads it and the Shell is told.
  const jar = await cookies();
  const signedIn = jar.has(COOKIE);
  // Light or dark and the motion choice, as Settings › Appearance last left them (lib/appearance.tsx).
  const jarvis = jar.get(THEME_COOKIE)?.value === "jarvis";
  const mode = !jarvis && jar.get(MODE_COOKIE)?.value === "light" ? "light" : "dark";
  const still = jar.get(MOTION_COOKIE)?.value === "reduce";
  // suppressHydrationWarning: a phone's password manager (Chrome's, for one)
  // stamps its own attributes on <html> and on credential forms before React
  // hydrates; they are not ours and React must not report them as a mismatch.
  return (
    <html
      lang="en"
      className="h-full antialiased"
      data-mode={mode}
      data-theme={jarvis ? "jarvis" : undefined}
      data-motion={still ? "reduce" : undefined}
      suppressHydrationWarning
    >
      <body className="min-h-full">
        <Appearance />
        <JarvisHud />
        <TooltipProvider delayDuration={300}>
          {/* The rail + the leaf, sharing one collapse state so the burger moves both. */}
          <Shell signedIn={signedIn}>{children}</Shell>
          <Shortcuts />
          <DesktopDoor />
        </TooltipProvider>
        <Toaster />
        <HandOffLayer />
      </body>
    </html>
  );
}
