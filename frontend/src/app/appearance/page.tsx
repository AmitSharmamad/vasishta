// Settings › Appearance: how the app looks in this browser. Light or dark, the
// desktop's look, background and colour, the typeface, and motion
// (components/vasishta/theme-prefs.tsx); nothing here reaches the server.
import type { Metadata } from "next";
import { SettingsGroup } from "@/components/app/settings-section";
import { RecordLeaf } from "@/components/vasishta/record-leaf";
import { ThemePrefs } from "@/components/vasishta/theme-prefs";

export const metadata: Metadata = {
  title: "Appearance · Settings · Vasishta",
  description: "Light or dark, the desktop's look and background, the typeface and motion.",
};

export default function AppearancePage() {
  return (
    <RecordLeaf name="Appearance" tagline="How Vasishta looks in this browser.">
      <SettingsGroup title="This browser" note="Changes apply at once on every open page.">
        <ThemePrefs />
      </SettingsGroup>
    </RecordLeaf>
  );
}
