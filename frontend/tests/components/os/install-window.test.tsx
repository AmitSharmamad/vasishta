// The install or uninstall the chat runs, as the desktop's window: a bar that fills, what was refused, what each package brought.
import { expect, spyOn, test } from "bun:test";
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import type { AppRow } from "@/lib/agent";
import type { Installing } from "@/lib/chat-stream";
import type { Install } from "@/lib/installs";
import { DesktopOpen } from "@/components/os/open";
import { InstallPill, InstallWindow } from "@/components/os/install-window";
import { packagesChanged, usePackages } from "@/components/os/packages";
import { answer, json } from "../../fetch";

function step(name: string, state: Installing["state"], index: number, total: number, extra: Partial<Installing> = {}): Installing {
  return { name, state, index, total, ...extra };
}

function app(name: string, extra: Partial<AppRow> = {}): AppRow {
  return { name, description: "", opens: [], default_for: [], control: null, version: null, entry: null, origin: "package", updated_at: "", ...extra };
}

function installOf(steps: Installing[], extra: Partial<Install> = {}): Install {
  return { key: "k", tool: "install", packages: false, steps, done: false, ...extra };
}

/** The packages installed, as the server now answers them, once every reader has them. */
async function packagesAre(rows: AppRow[]) {
  answer("GET /api/agent/apps", json(rows));
  const reader = renderHook(() => usePackages());
  packagesChanged();
  await waitFor(() => expect(reader.result.current.map((row) => row.name)).toEqual(rows.map((row) => row.name)));
  reader.unmount();
}

test("while it runs it names the service now installing, counts the steps, and only hides", () => {
  const said: string[] = [];
  const install = installOf([step("github", "installed", 0, 3), step("slack", "started", 1, 3)]);
  render(<InstallWindow install={install} onHide={() => said.push("hide")} onClose={() => said.push("close")} />);
  expect(screen.getByRole("heading", { name: "Installing 3 services" })).toBeTruthy();
  expect(screen.getByText("slack")).toBeTruthy();
  expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("1");
  expect(screen.getByText("1 of 3")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Close" }).hasAttribute("disabled")).toBe(true);
  for (const hide of screen.getAllByRole("button", { name: "Hide" })) fireEvent.click(hide);
  expect(said).toEqual(["hide", "hide"]);
});

test("ended with refusals, it lists each one with its reason and Close closes", () => {
  const said: string[] = [];
  const install = installOf([step("github", "installed", 0, 2), step("slack", "refused", 1, 2, { message: "bad document" })], { done: true });
  render(<InstallWindow install={install} onHide={() => {}} onClose={() => said.push("close")} />);
  expect(screen.getByRole("heading", { name: "Installed 1 of 2 services" })).toBeTruthy();
  expect(screen.getByText("1 refused. Each one's reason is below.")).toBeTruthy();
  expect(screen.getByText("bad document")).toBeTruthy();
  fireEvent.click(screen.getAllByRole("button", { name: "Close" }).at(-1)!);
  expect(said).toEqual(["close"]);
});

test("Details opens the log of every step", () => {
  const install = installOf([step("github", "installed", 0, 3), step("slack", "refused", 1, 3, { refusal: "conflict" }), step("jira", "started", 2, 3)]);
  render(<InstallWindow install={install} onHide={() => {}} onClose={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "Details" }));
  const log = document.getElementById("install-window-log")!;
  expect(log.textContent).toContain("github installed");
  expect(log.textContent).toContain("slack refused: conflict");
  expect(log.textContent).toContain("Installing jira…");
});

test("a clean end closes itself after a beat", async () => {
  const real = globalThis.setTimeout;
  const soon = spyOn(globalThis, "setTimeout").mockImplementation(((fn: () => void, ms?: number) => real(fn, ms === 2000 ? 0 : ms)) as typeof setTimeout);
  let closed = false;
  const install = installOf([step("github", "installed", 0, 1)], { done: true });
  render(<InstallWindow install={install} onHide={() => {}} onClose={() => (closed = true)} />);
  expect(screen.getByText("All 1 installed.")).toBeTruthy();
  await act(() => new Promise((done) => real(done, 20)));
  soon.mockRestore();
  expect(closed).toBe(true);
});

test("installed packages list what each brought, with Open and Connect", async () => {
  await packagesAre([app("raga", { entry: "index.html", version: "1.2", opens: ["mp3"] }), app("bank", { entry: "index.html" }), app("notes")]);
  const opened: string[] = [];
  const install = installOf(
    [
      step("raga", "installed", 0, 4),
      step("bank", "installed", 1, 4, { documents: 3 }),
      step("weather", "installed", 2, 4, { documents: 2 }),
      step("notes", "installed", 3, 4),
    ],
    { packages: true, done: true },
  );
  render(
    <DesktopOpen.Provider value={(href) => opened.push(href)}>
      <InstallWindow install={install} onHide={() => {}} onClose={() => {}} />
    </DesktopOpen.Provider>,
  );
  expect(screen.getByRole("heading", { name: "Installed 4 of 4 packages" })).toBeTruthy();
  expect(screen.getByTitle("An app that opens mp3")).toBeTruthy();
  expect(screen.getByText("1.2")).toBeTruthy();
  expect(screen.getByTitle("A service with 3 documents, and an app")).toBeTruthy();
  expect(screen.getByTitle("A service with 2 documents")).toBeTruthy();
  expect(screen.getByTitle("An app")).toBeTruthy();
  fireEvent.click(screen.getAllByRole("button", { name: "Open" })[0]!);
  fireEvent.click(screen.getAllByRole("button", { name: "Connect" })[1]!);
  expect(opened).toEqual(["/apps/raga", "/applications?open=weather"]);
  await packagesAre([]);
});

test("a package still installing, or refused, says so on its row", () => {
  const install = installOf([step("raga", "started", 0, 2), step("bank", "refused", 1, 2, { message: "broken manifest" })], { packages: true });
  render(<InstallWindow install={install} onHide={() => {}} onClose={() => {}} />);
  expect(screen.getByRole("img", { name: "Installing" })).toBeTruthy();
  expect(screen.getByRole("img", { name: "Refused" })).toBeTruthy();
  expect(screen.getByText("broken manifest")).toBeTruthy();
});

test("an uninstall of a package says its app left Apps, and a service what went with it", async () => {
  await packagesAre([app("raga", { entry: "index.html" })]);
  const install = installOf([step("raga", "removed", 0, 2), step("github", "removed", 1, 2)], { tool: "uninstall", done: true });
  render(<InstallWindow install={install} onHide={() => {}} onClose={() => {}} />);
  expect(screen.getByRole("heading", { name: "Uninstalled 2 of 2 packages" })).toBeTruthy();
  expect(screen.getByTitle("Its app left Apps, with everything Vasishta kept for it")).toBeTruthy();
  expect(screen.getByTitle("Removed, with its documents, credential and webhooks")).toBeTruthy();
  await packagesAre([]);
});

test("an uninstall of services alone speaks of services", () => {
  const install = installOf([step("github", "started", 0, 1)], { tool: "uninstall" });
  render(<InstallWindow install={install} onHide={() => {}} onClose={() => {}} />);
  expect(screen.getByRole("heading", { name: "Uninstalling 1 services" })).toBeTruthy();
});

test("the hidden pill counts the steps and shows the window again", () => {
  let shown = false;
  const running = installOf([step("github", "installed", 0, 2), step("slack", "started", 1, 2)]);
  const { rerender } = render(<InstallPill install={running} onShow={() => (shown = true)} />);
  expect(screen.getByRole("button").textContent).toBe("Installing 1 of 2");
  fireEvent.click(screen.getByRole("button"));
  expect(shown).toBe(true);
  rerender(<InstallPill install={installOf([step("github", "installed", 0, 1)], { done: true })} onShow={() => {}} />);
  expect(screen.getByRole("button").textContent).toBe("Installed 1 of 1");
});
