// The system menu on the Vasishta mark: About first, the system's places, the recent chats, closing windows, help, and stepping away.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ChatRow } from "@/lib/agent";
import { SystemMenu } from "@/components/os/system-menu";
import { answer, json } from "../../fetch";
import { router } from "../../next";

const CHATS: ChatRow[] = [{ id: "a", name: "Tea plans", at: "2026-12-19T10:00:00Z", started: "2026-12-19T09:00:00Z" }];

function renderMenu(said: string[], who: string | null = "amara") {
  render(
    <SystemMenu
      who={who}
      chats={CHATS}
      onAbout={() => said.push("about")}
      onOpen={(href) => said.push(`open ${href}`)}
      onChat={(id) => said.push(`chat ${id}`)}
      onApps={() => said.push("apps")}
      onCloseAll={() => said.push("close all")}
      onLock={() => said.push("lock")}
    />,
  );
}

function pick(name: string | RegExp) {
  fireEvent.pointerDown(screen.getByRole("button", { name: "Vasishta menu" }), { button: 0, ctrlKey: false, pointerType: "mouse" });
  fireEvent.click(screen.getByRole("menuitem", { name }));
}

test("each row does what it names", () => {
  const said: string[] = [];
  renderMenu(said);
  pick("About Vasishta");
  pick(/^Settings…/);
  pick("Appearance…");
  pick(/^Apps/);
  pick("Close all windows");
  pick(/^Manual/);
  pick(/^Lock screen/);
  expect(said).toEqual(["about", "open /admin/settings", "open /appearance", "apps", "close all", "open /manual", "lock"]);
});

test("rows name their shortcut while it is on", () => {
  renderMenu([]);
  fireEvent.pointerDown(screen.getByRole("button", { name: "Vasishta menu" }), { button: 0, ctrlKey: false, pointerType: "mouse" });
  expect(screen.getByRole("menuitem", { name: /^Settings…/ }).textContent).toMatch(/,$/);
});

test("Recent chats offers a new chat and the latest chats", () => {
  const said: string[] = [];
  renderMenu(said);
  fireEvent.pointerDown(screen.getByRole("button", { name: "Vasishta menu" }), { button: 0, ctrlKey: false, pointerType: "mouse" });
  fireEvent.click(screen.getByRole("menuitem", { name: "Recent chats" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Tea plans" }));
  pick("Recent chats");
  fireEvent.click(screen.getByRole("menuitem", { name: /^New chat/ }));
  expect(said).toEqual(["chat a", "chat null"]);
});

test("Keyboard shortcuts opens the shortcuts dialog", () => {
  const heard: string[] = [];
  const listen = (event: Event) => heard.push(event.type);
  renderMenu([]);
  window.addEventListener("vasishta:shortcuts", listen);
  pick(/^Keyboard shortcuts/);
  window.removeEventListener("vasishta:shortcuts", listen);
  expect(heard).toEqual(["vasishta:shortcuts"]);
});

test("Log out names who leaves and ends the token", async () => {
  answer("POST /api/agent/logout", json({}));
  renderMenu([]);
  pick("Log out amara…");
  await waitFor(() => expect(router.pushed).toEqual(["/"]));
});

test("before the name arrives Log out names nobody", () => {
  renderMenu([], null);
  fireEvent.pointerDown(screen.getByRole("button", { name: "Vasishta menu" }), { button: 0, ctrlKey: false, pointerType: "mouse" });
  expect(screen.getByRole("menuitem", { name: "Log out…" })).toBeTruthy();
});
