// The Store lists packages and built-in apps, filters them by place and words, and installs or uninstalls a package from its page.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { StoreApp } from "@/components/os/apps/store";
import { Toaster } from "@/components/ui/sonner";
import { packagesChanged } from "@/components/os/packages";
import type { AppRow } from "@/lib/agent";
import type { Listed } from "@/lib/store";
import { answer, asked, json } from "../../../fetch";
import { router, routerState } from "../../../next";

function listed(over: Partial<Listed> = {}): Listed {
  return {
    name: "acme",
    version: "2.0.0",
    description: "acme: tracks orders, ships them. And more.",
    service: { auth: "key", documents: 1200 },
    app: { opens: ["csv", "json"], default_for: [] },
    file: "acme-2.0.0.agent",
    bytes: 2048,
    sha256: "0",
    ...over,
  };
}

function appRow(over: Partial<AppRow> = {}): AppRow {
  return {
    name: "acme",
    description: "",
    opens: [],
    default_for: [],
    control: null,
    version: "2.0.0",
    entry: "index.html",
    origin: "package",
    updated_at: "2026-12-01T00:00:00Z",
    ...over,
  };
}

/** The packages installed, read again as an install or uninstall would make the desktop read them. */
async function installedAre(rows: AppRow[]) {
  answer("GET /api/agent/apps", json(rows));
  packagesChanged();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

test("Discover features the first package not installed, then a shelf per category", async () => {
  await installedAre([]);
  render(<StoreApp catalog={[listed()]} />);
  const featured = screen.getByRole("region", { name: "Featured" });
  expect(within(featured).getByText("Acme")).toBeTruthy();
  expect(within(featured).getByText("Tracks orders")).toBeTruthy();
  expect(within(featured).getByText("Connect your tools.")).toBeTruthy();
  expect(screen.getByRole("region", { name: "Integrations" })).toBeTruthy();
  const apps = screen.getByRole("region", { name: "Apps" });
  expect(within(apps).getByRole("link", { name: /See all 15/ }).getAttribute("href")).toBe("/store?show=apps");
  expect(screen.getByRole("region", { name: "Games" })).toBeTruthy();
});

test("with every package installed Discover features Notepad, and Open goes to its app", async () => {
  await installedAre([]);
  render(<StoreApp catalog={[]} />);
  const featured = screen.getByRole("region", { name: "Featured" });
  expect(within(featured).getByText("New on your desktop.")).toBeTruthy();
  fireEvent.click(within(featured).getByRole("button", { name: "Open" }));
  expect(router.pushed).toEqual(["/notepad"]);
});

test("a known package is spelled its own way with its own line", async () => {
  await installedAre([]);
  render(<StoreApp catalog={[listed({ name: "raga", description: "raga: songs" })]} />);
  expect(screen.getAllByText("Raga").length).toBeGreaterThan(0);
  expect(screen.getAllByText("Songs the agent writes, played here.").length).toBeGreaterThan(0);
});

test("a filter lists what matches its words, and says when nothing does", async () => {
  await installedAre([]);
  routerState.search = "q=chess";
  const { unmount } = render(<StoreApp catalog={[listed()]} />);
  expect(screen.getByText("1 for “chess”")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Chess" }).getAttribute("href")).toBe("/store?q=chess&open=chess");
  unmount();

  routerState.search = "q=zzzz";
  render(<StoreApp catalog={[listed()]} />);
  expect(screen.getByText("Nothing matches")).toBeTruthy();
});

test("Games lists only the games", async () => {
  await installedAre([]);
  routerState.search = "show=games";
  render(<StoreApp catalog={[listed()]} />);
  expect(screen.getByText("For a break between runs.")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Sudoku" })).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Notepad" })).toBeNull();
});

test("Updates lists a package whose installed version is older, with Update as its step", async () => {
  await installedAre([appRow({ version: "1.0.0" })]);
  routerState.search = "show=updates";
  render(<StoreApp catalog={[listed()]} />);
  await screen.findByRole("button", { name: "Update Acme" });
  expect(screen.getByText("Packages with a newer version.")).toBeTruthy();
});

test("Updates with nothing newer says everything is up to date", async () => {
  await installedAre([]);
  routerState.search = "show=updates";
  render(<StoreApp catalog={[listed()]} />);
  expect(screen.getByText("Everything is up to date")).toBeTruthy();
});

test("Installed lists the built-in apps and the packages added, not the ones left out", async () => {
  await installedAre([]);
  routerState.search = "show=installed";
  render(<StoreApp catalog={[listed()]} />);
  expect(screen.getByRole("link", { name: "Notepad" })).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Acme" })).toBeNull();
});

test("an installed package with no app of its own offers its service settings", async () => {
  await installedAre([appRow()]);
  routerState.search = "show=integrations";
  render(<StoreApp catalog={[listed({ app: null })]} />);
  fireEvent.click(await screen.findByRole("button", { name: "Settings" }));
  expect(router.pushed).toEqual(["/applications?open=acme"]);
});

test("a built-in app's page shows its facts and the types it opens", async () => {
  await installedAre([]);
  routerState.search = "open=gallery";
  render(<StoreApp catalog={[]} />);
  expect(screen.getByRole("heading", { name: "Gallery" })).toBeTruthy();
  expect(screen.getByText("Nothing to download")).toBeTruthy();
  expect(screen.getByText(".pdf")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Store" }).getAttribute("href")).toBe("/store");
});

test("a package's page installs it: kept in the sandbox, then the install tool with the click as approval", async () => {
  await installedAre([]);
  answer("POST /marketplace/acme/file", json({ path: "/sandbox/acme.agent" }));
  answer("POST /api/agent/tools/install", json([{ name: "acme", installed: { name: "acme" }, refusal: null, message: null }]));
  routerState.search = "open=acme";
  render(<StoreApp catalog={[listed()]} />);
  expect(screen.getByText("Signs in with an API key · 1,200 documents the agent can search")).toBeTruthy();
  expect(screen.getByText("Opens .csv and .json. Runs sandboxed, seeing only what you open in it.")).toBeTruthy();
  expect(screen.getByText("2.0 KB")).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "Get" }));
  await screen.findByRole("button", { name: "Uninstall" });
  const install = asked.find((call) => call.url.endsWith("/tools/install"));
  expect(JSON.parse(install?.body ?? "{}")).toEqual({ reason: "Install a package from the desktop", packages: ["/sandbox/acme.agent"], dry_run: false });
  expect(screen.getByRole("button", { name: "Connect" })).toBeTruthy();
});

test("a package the sandbox cannot keep shows why", async () => {
  await installedAre([]);
  answer("POST /marketplace/acme/file", json({ message: "not in the marketplace" }, 404));
  routerState.search = "open=acme";
  render(<StoreApp catalog={[listed()]} />);
  fireEvent.click(screen.getByRole("button", { name: "Get" }));
  expect((await screen.findByRole("alert")).textContent).toBe("not in the marketplace");
});

test("a card whose install is refused says so in a toast, as the card has no room for it", async () => {
  await installedAre([]);
  answer("POST /marketplace/acme/file", json({ path: "/sandbox/acme.agent" }));
  answer("POST /api/agent/tools/install", json([{ name: "acme", installed: null, refusal: "unreachable", message: "the embedder did not answer" }]));
  routerState.search = "";
  render(
    <>
      <StoreApp catalog={[listed()]} />
      <Toaster />
    </>,
  );
  fireEvent.click(screen.getAllByRole("button", { name: "Get Acme" })[0]);
  expect(await screen.findByText("Couldn't install Acme: the embedder did not answer")).toBeTruthy();
  expect(screen.getAllByRole("button", { name: "Get Acme" }).length).toBeGreaterThan(0);
});

test("an installed package's page uninstalls it, and a refusal shows its message", async () => {
  await installedAre([appRow()]);
  answer("POST /api/agent/tools/uninstall", json([{ removed: false, message: "it is in use" }]));
  routerState.search = "open=acme";
  render(<StoreApp catalog={[listed()]} />);
  fireEvent.click(await screen.findByRole("button", { name: "Uninstall" }));
  expect((await screen.findByRole("alert")).textContent).toBe("it is in use");
});

test("an uninstall that goes through leaves the package to Get again", async () => {
  await installedAre([]);
  answer("POST /api/agent/tools/uninstall", json([{ removed: true }]));
  routerState.search = "open=acme";
  render(<StoreApp catalog={[listed({ standing: "installed" })]} />);
  fireEvent.click(screen.getByRole("button", { name: "Uninstall" }));
  await screen.findByRole("button", { name: "Get" });
});

test("an update's page says which version is installed", async () => {
  await installedAre([appRow({ version: "1.0.0" })]);
  routerState.search = "open=acme";
  render(<StoreApp catalog={[listed()]} />);
  await screen.findByText("You have version 1.0.0.");
});

test("an install whose answer cannot be read ends with a reason, not on Installing", async () => {
  await installedAre([]);
  answer("POST /marketplace/acme/file", new Response("not json"));
  routerState.search = "open=acme";
  render(<StoreApp catalog={[listed()]} />);
  fireEvent.click(screen.getByRole("button", { name: "Get" }));
  expect((await screen.findByRole("alert")).textContent).toBe("cannot reach the agent. Is it running?");
});
