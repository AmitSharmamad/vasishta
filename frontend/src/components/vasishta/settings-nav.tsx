"use client";

// The settings pages' own nav, beside the page (Shell draws it on any settings
// path): the rail never changes, Settings at its foot is the active row, and
// this column lists General, Services, Tools, Search and Web, the way GitHub,
// Vercel and Stripe keep their main nav and give settings a sub-nav. On a
// phone it is a row of link tabs under the page title instead (SettingsTabs).
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NavTabs } from "@/components/app/nav-tabs";
import { cn } from "@/lib/utils";
import { isAt, SETTINGS } from "./primary-nav";

export function SettingsNav() {
  const path = usePathname();
  return (
    <>
      <nav
        aria-labelledby="settings-nav-title"
        className="sticky top-0 hidden h-dvh w-56 shrink-0 flex-col gap-0.5 overflow-y-auto px-3 pt-8 md:flex"
      >
        <h2 id="settings-nav-title" className="mb-3 px-2.5 text-ui font-medium text-faint">
          Settings
        </h2>
        {SETTINGS.map((link) => {
          const active = isAt(path, link);
          return (
            <Link
              key={link.href}
              href={link.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-9 items-center gap-2.5 rounded-md px-2.5 text-sm transition-colors",
                active ? "bg-wash font-medium text-foreground" : "text-muted-foreground hover:bg-wash hover:text-foreground",
              )}
            >
              <link.Icon className="size-4 shrink-0" aria-hidden />
              {link.label}
            </Link>
          );
        })}
      </nav>
    </>
  );
}

/** On a phone, where the column has no room, the same pages as link tabs
 *  under the page's title (PageHeader draws it; nothing off a settings page). */
export function SettingsTabs() {
  const path = usePathname();
  if (!isSettingsPath(path)) return null;
  return (
    <div className="mt-4 md:hidden">
      <NavTabs
        label="Settings"
        tabs={SETTINGS.map((link) => ({ href: link.href, label: link.label, current: isAt(path, link) }))}
      />
    </div>
  );
}

/** Whether a path is a settings page, so Shell knows to draw the nav. */
export function isSettingsPath(path: string): boolean {
  return SETTINGS.some((link) => isAt(path, link));
}
