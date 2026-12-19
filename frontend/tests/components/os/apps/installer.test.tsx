// The installer checks a .agent file before it writes anything, installs it on a click, and uninstalls the other way round.
import { expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { InstallerApp, called, run, typesOf } from "@/components/os/apps/installer";
import { packagesChanged } from "@/components/os/packages";
import type { AppRow } from "@/lib/agent";
import { answer, asked, json } from "../../../fetch";
import { router } from "../../../next";

const FILE = { path: "/sandbox/acme-1.0.0.agent", name: "acme-1.0.0.agent" };

function installed(over: Partial<{ auth: string; documents: number; app: boolean; version: string | null }> = {}) {
  return { name: "acme", auth: "key", documents: 12, written: false, version: "1.0.0", app: true, ...over };
}

function appRow(over: Partial<AppRow> = {}): AppRow {
  return {
    name: "acme",
    description: "Acme's own app.",
    opens: ["csv", "json"],
    default_for: [],
    control: null,
    version: "1.0.0",
    entry: "index.html",
    origin: "package",
    updated_at: "2026-12-01T00:00:00Z",
    ...over,
  };
}

function bodyOf(index: number): Record<string, unknown> {
  return JSON.parse(asked[index]?.body ?? "{}") as Record<string, unknown>;
}

test("several types read as a list joined by and, and a MIME type stays as it is", () => {
  expect(typesOf(["csv", "json", "text/plain"])).toBe(".csv, .json and text/plain");
  expect(typesOf(["csv"])).toBe(".csv");
  expect(typesOf([])).toBe("");
});

test("a tool held for approval is approved by the same click", async () => {
  answer("POST /api/agent/tools/install", json({ pending: "p1" }, 202));
  answer("POST /api/agent/tools/pending/p1", json([{ name: "acme" }]));
  const res = await called("install", { packages: ["x"] });
  expect(await res.json()).toEqual([{ name: "acme" }]);
  expect(asked[1]?.body).toBe(JSON.stringify({ approve: true }));
});

test("a refused install comes back as an outcome with the server's message", async () => {
  answer("POST /api/agent/tools/install", json({ refusal: "bad_package", message: "the digest is wrong" }, 400));
  expect(await run("/p", true)).toEqual({ name: "", installed: null, refusal: "bad_package", message: "the digest is wrong" });
});

test("a malformed call's detail or its status becomes the message", async () => {
  answer("POST /api/agent/tools/install", json({ detail: "field required" }, 422));
  expect((await run("/p", true)).message).toBe("field required");
  answer("POST /api/agent/tools/install", new Response("oops", { status: 500 }));
  expect(await run("/p", true)).toEqual({ name: "", installed: null, refusal: "error", message: "the agent replied HTTP 500" });
});

test("an empty batch comes back as nothing", async () => {
  answer("POST /api/agent/tools/install", json([]));
  expect((await run("/p", false)).refusal).toBe("empty");
});

test("with no file the installer says there is nothing to install", () => {
  render(<InstallerApp file={null} />);
  expect(screen.getByText("Nothing to install")).toBeTruthy();
});

test("a checked package shows both halves, then installs and offers Connect and Open", async () => {
  answer("POST /api/agent/tools/install", () => json([{ name: "acme", installed: installed(), refusal: null, message: null }]));
  answer("GET /api/agent/apps", json([appRow(), appRow({ name: "other", origin: "desktop" })]));
  render(<InstallerApp file={FILE} />);
  expect(screen.getByText("Checking the package…")).toBeTruthy();

  await screen.findByText("Checked. Its files are whole and nothing is written until you install.");
  expect(bodyOf(0)).toEqual({ reason: "Check a package before installing it", packages: [FILE.path], dry_run: true });
  expect(screen.getByText("Signs in with an API key · 12 documents the agent can search")).toBeTruthy();
  expect(screen.getByText("You connect it after it is in.")).toBeTruthy();
  expect(screen.getByText("Opens in a window of its own")).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "Install" }));
  await screen.findByText("Installed just now. Its app is in Apps; the service is in Services.");
  expect(bodyOf(1).dry_run).toBe(false);
  await screen.findByText("Opens .csv and .json files");
  expect(screen.getByText("Acme's own app.")).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "Connect" }));
  fireEvent.click(screen.getByRole("button", { name: "Open acme" }));
  expect(router.pushed).toEqual(["/applications?open=acme", "/apps/acme"]);
});

test("a service alone with no sign-in needs no Connect and lives in Services", async () => {
  const facts = installed({ auth: "public", app: false, version: null });
  answer("POST /api/agent/tools/install", () => json([{ name: "acme", installed: facts, refusal: null, message: null }]));
  render(<InstallerApp file={FILE} />);
  await screen.findByText("Needs no sign-in · 12 documents the agent can search");
  fireEvent.click(screen.getByRole("button", { name: "Install" }));
  await screen.findByText("Installed just now. It is in Services.");
  expect(screen.queryByRole("button", { name: "Connect" })).toBeNull();
});

test("an app alone, with no documents and no sign-in, lives in Apps", async () => {
  const facts = installed({ auth: "public", documents: 0 });
  answer("POST /api/agent/tools/install", () => json([{ name: "acme", installed: facts, refusal: null, message: null }]));
  render(<InstallerApp file={FILE} />);
  await screen.findByText("Opens in a window of its own");
  fireEvent.click(screen.getByRole("button", { name: "Install" }));
  await screen.findByText("Installed just now. It is in Apps.");
  expect(screen.queryByText("A service the agent can call")).toBeNull();
});

test("a package the check refuses shows why and offers no Install", async () => {
  answer("POST /api/agent/tools/install", json([{ name: "acme", installed: null, refusal: "bad_package", message: "a file is missing" }]));
  render(<InstallerApp file={FILE} />);
  expect((await screen.findByRole("alert")).textContent).toBe("a file is missing");
  expect(screen.getByText("This package cannot be installed")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Install" })).toBeNull();
});

test("an install the server refuses after the check shows its refusal", async () => {
  let calls = 0;
  answer("POST /api/agent/tools/install", () => {
    calls += 1;
    if (calls === 1) return json([{ name: "acme", installed: installed(), refusal: null, message: null }]);
    return json([{ name: "acme", installed: null, refusal: "taken", message: null }]);
  });
  render(<InstallerApp file={FILE} />);
  fireEvent.click(await screen.findByRole("button", { name: "Install" }));
  expect((await screen.findByRole("alert")).textContent).toBe("taken");
});

test("uninstall lists the app and the service that go with the package, then removes them", async () => {
  answer("GET /api/agent/apps", json([appRow()]));
  answer("GET /api/agent/services/acme", json({ name: "acme" }));
  answer("POST /api/agent/tools/uninstall", json([{ removed: true }]));
  packagesChanged();
  render(<InstallerApp file={null} remove="acme" />);
  await screen.findByText("Opens .csv and .json files; it leaves Apps");
  await screen.findByText("With its documents, credential and webhooks");
  expect(screen.getByText("Uninstall acme?")).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "Uninstall" }));
  await screen.findByText("acme is uninstalled");
  expect(screen.getByText("What went")).toBeTruthy();
  const sent = asked.find((call) => call.url.endsWith("/tools/uninstall"));
  expect(JSON.parse(sent?.body ?? "{}")).toEqual({ reason: "Uninstall a package from the desktop", names: ["acme"] });
});

test("a name nothing answers to is not installed and cannot be uninstalled", async () => {
  answer("GET /api/agent/apps", json([]));
  packagesChanged();
  render(<InstallerApp file={null} remove="ghost" />);
  await screen.findByText("No package named ghost is installed.");
  expect((screen.getByRole("button", { name: "Uninstall" }) as HTMLButtonElement).disabled).toBe(true);
});

test("a refused uninstall shows the server's detail", async () => {
  answer("GET /api/agent/apps", json([]));
  answer("GET /api/agent/services/acme", json({ name: "acme" }));
  answer("POST /api/agent/tools/uninstall", json({ detail: "not allowed" }, 403));
  packagesChanged();
  render(<InstallerApp file={null} remove="acme" />);
  await waitFor(() => expect((screen.getByRole("button", { name: "Uninstall" }) as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByRole("button", { name: "Uninstall" }));
  expect((await screen.findByRole("alert")).textContent).toBe("not allowed");
});
