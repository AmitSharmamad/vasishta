// The packages installed, desktop-wide: read from GET /apps, and read again when one changes.
import { expect, test } from "bun:test";
import { renderHook, waitFor } from "@testing-library/react";
import type { AppRow } from "@/lib/agent";
import { PACKAGES_CHANGED, packagesChanged, useApps, usePackages } from "@/components/os/packages";
import { answer, json } from "../../fetch";

function row(name: string, origin: AppRow["origin"]): AppRow {
  return { name, origin, description: "", opens: [], default_for: [], control: null, version: null, entry: null, updated_at: "2026-12-01T00:00:00Z" };
}

test("the packages are the package rows among every app; a change reads them again", async () => {
  answer("GET /api/agent/apps", json([row("bank", "package"), row("chats", "default")]));
  const { result } = renderHook(() => ({ packages: usePackages(), apps: useApps() }));
  packagesChanged();
  await waitFor(() => expect(result.current.apps.map((app) => app.name)).toEqual(["bank", "chats"]));
  expect(result.current.packages.map((app) => app.name)).toEqual(["bank"]);

  answer("GET /api/agent/apps", json([row("mail", "package")]));
  packagesChanged();
  await waitFor(() => expect(result.current.packages.map((app) => app.name)).toEqual(["mail"]));
});

test("a refused read is no packages", async () => {
  answer("GET /api/agent/apps", json({ detail: "no" }, 500));
  const { result } = renderHook(() => usePackages());
  packagesChanged();
  await waitFor(() => expect(result.current).toEqual([]));
});

test("the change is told by one event", () => {
  expect(PACKAGES_CHANGED).toBe("vasishta-apps");
});
