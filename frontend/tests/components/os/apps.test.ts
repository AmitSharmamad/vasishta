// The desktop's apps in one list: which window an address belongs to, its app, its frame.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { APPS, PACKAGES, appFor, atPlace, frameFor, inSettings, packageLabel, windowOf } from "@/components/os/apps";

test("the apps begin with Chats and hold Terminal and System Monitor", () => {
  expect(APPS[0]!.label).toBe("Chats");
  expect(APPS.map((app) => app.href)).toContain("/terminal");
  expect(APPS.map((app) => app.href)).toContain("/monitor");
});

test("Settings' pages are in Settings, other pages are not", () => {
  expect(inSettings("/appearance")).toBe(true);
  expect(inSettings("/admin/settings?tab=models")).toBe(true);
  expect(inSettings("/memories")).toBe(false);
});

test("the Library's places share one window, Settings' pages another, every other app its own", () => {
  expect(windowOf("/sandbox")).toBe("library");
  expect(windowOf("/webhooks/12")).toBe("library");
  expect(windowOf("/appearance")).toBe("settings");
  expect(windowOf("/clock")).toBe("clock");
});

test("a package's name reads with each word capitalised", () => {
  expect(packageLabel("google-calendar")).toBe("Google Calendar");
  expect(packageLabel("my_app")).toBe("My App");
});

test("an address finds its app by its first part", () => {
  expect(appFor("/terminal").label).toBe("Terminal");
  expect(appFor("/sandbox?q=x").label).toBe("Sandbox");
});

test("an installed package is its own app, with its glyph when it has one", () => {
  const bank = appFor("/apps/bank/accounts");
  expect(bank).toEqual({ href: "/apps/bank", label: "Bank", Icon: PACKAGES.bank! });
  expect(appFor("/apps/zebra-notes").label).toBe("Zebra Notes");
});

test("an unknown address is an app named for its first part, the root a Window", () => {
  expect(appFor("/nowhere/1").label).toBe("nowhere");
  expect(appFor("/").label).toBe("Window");
});

test("an address is at a place when its path matches and it holds every part the place names", () => {
  expect(atPlace("/memories?place=fact&q=tea", "/memories?place=fact")).toBe(true);
  expect(atPlace("/memories", "/memories?place=fact")).toBe(false);
  expect(atPlace("/clock", "/memories")).toBe(false);
});

test("a window keeps its home's frame while at one of the home's places", () => {
  const settings = frameFor("/admin/settings", "/appearance");
  expect(settings?.places?.length).toBeGreaterThan(0);
  expect(frameFor("/tools", "/tools/rest")?.places?.[0]?.label).toBe("All tools");
});

test("elsewhere a window wears the frame of the app it is at, or none", () => {
  expect(frameFor("/clock", "/memories")?.filter).toBe("q");
  expect(frameFor("/clock", "/terminal")).toBeNull();
});
