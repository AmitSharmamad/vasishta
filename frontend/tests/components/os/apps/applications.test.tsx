// Applications shows each service as a folder, filters them, opens a folder's documents, and opens a document in Text Editor.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { ApplicationsApp } from "@/components/os/apps/applications";
import type { Entry, ServiceRow } from "@/lib/agent";
import { router, routerState } from "../../../next";

function service(name: string): ServiceRow {
  return { id: name, name, config: { tool: "rest" }, state: "current", installed_at: "", auth: null, registered: true, credential: "held", expires_at: null };
}

const SERVICES = [service("github"), service("slack")];
const DOCUMENTS: Entry[] = [
  { id: "doc#abc123", key: "GET /repos" },
  { id: "doc#def456", key: "POST /issues" },
];

function docHref(id: string): string {
  return `/text-editor?view=Document&item=${encodeURIComponent(JSON.stringify({ id }))}`;
}

test("every service is a folder; a click picks it and a double click opens it", () => {
  render(<ApplicationsApp services={SERVICES} service={null} documents={[]} open={null} panel={null} />);
  const github = screen.getByRole("button", { name: "github" });
  fireEvent.click(github);
  expect(github.getAttribute("aria-pressed")).toBe("true");
  fireEvent.doubleClick(github);
  expect(router.pushed).toEqual(["/applications?service=github"]);
});

test("the filter keeps the folders whose name holds every word, and says when none do", () => {
  routerState.search = "q=sla";
  const { unmount } = render(<ApplicationsApp services={SERVICES} service={null} documents={[]} open={null} panel={null} />);
  expect(screen.queryByRole("button", { name: "github" })).toBeNull();
  expect(screen.getByRole("button", { name: "slack" })).toBeTruthy();
  unmount();
  routerState.search = "q=zzz";
  render(<ApplicationsApp services={SERVICES} service={null} documents={[]} open={null} panel={null} />);
  expect(screen.getByText("No service matches")).toBeTruthy();
});

test("with no services it says how to install one", () => {
  render(<ApplicationsApp services={[]} service={null} documents={[]} open={null} panel={null} />);
  expect(screen.getByText("No services yet")).toBeTruthy();
});

test("the list view shows each service with its tool, and a folder's menu connects it", async () => {
  routerState.search = "view=list&error=old";
  render(<ApplicationsApp services={SERVICES} service={null} documents={[]} open="slack" panel={<aside>Panel of slack</aside>} />);
  expect(screen.getByText("Panel of slack")).toBeTruthy();
  expect(screen.getAllByText("rest").length).toBe(2);
  const row = screen.getByText("github").closest("tr")!;
  fireEvent.doubleClick(row);
  await act(async () => {
    fireEvent.contextMenu(row);
  });
  fireEvent.click(screen.getByRole("menuitem", { name: "Connect…" }));
  expect(router.pushed).toEqual(["/applications?service=github", "/applications?view=list&open=github"]);
});

test("a folder lists its documents by id; a click previews one, Open sends it to Text Editor", () => {
  render(<ApplicationsApp services={[]} service="github" documents={DOCUMENTS} open={null} panel={null} />);
  fireEvent.click(screen.getByRole("button", { name: "abc123" }));
  expect(screen.getByText("GET /repos")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Open in Text Editor" }));
  fireEvent.doubleClick(screen.getByRole("button", { name: "def456" }));
  fireEvent.click(screen.getByRole("button", { name: "Applications" }));
  expect(router.pushed).toEqual([docHref("doc#abc123"), docHref("doc#def456"), "/applications"]);
});

test("a folder's list view and filter match a document by its key", () => {
  routerState.search = "view=list&q=issues";
  render(<ApplicationsApp services={[]} service="github" documents={DOCUMENTS} open={null} panel={null} />);
  expect(screen.getByText("POST /issues")).toBeTruthy();
  expect(screen.queryByText("GET /repos")).toBeNull();
  fireEvent.doubleClick(screen.getByText("def456").closest("tr")!);
  expect(router.pushed).toEqual([docHref("doc#def456")]);
});

test("an empty folder says it brought nothing, and a filter that misses says so", () => {
  const { unmount } = render(<ApplicationsApp services={[]} service="github" documents={[]} open={null} panel={null} />);
  expect(screen.getByText("No documents")).toBeTruthy();
  unmount();
  routerState.search = "q=zzz";
  render(<ApplicationsApp services={[]} service="github" documents={DOCUMENTS} open={null} panel={null} />);
  expect(screen.getByText("No document matches")).toBeTruthy();
});
