// The service panel reads a service from the agent's server and lays out its connection, webhooks and details.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ServicePanel, serviceMenu, type ServiceParts } from "@/components/vasishta/service-panel";
import type { ServiceDetail, WebhookRow } from "@/lib/agent";
import { answer, asked, json } from "../../fetch";
import { router } from "../../next";

function service(given: Partial<ServiceDetail> = {}): ServiceDetail {
  return {
    id: "s1",
    name: "github",
    config: { tool: "rest", url: "https://api.github.com/v3", version: "1.2" },
    state: "current",
    installed_at: "2026-10-01T10:00:00Z",
    auth: "key",
    registered: true,
    credential: "missing",
    expires_at: null,
    spec: null,
    ...given,
  };
}

const hook: WebhookRow = {
  id: "w1",
  service_id: "s1",
  user_id: "u1",
  label: "push events",
  state: "live",
  config: { outcome: { kind: "agent" } },
  created_at: "2026-10-01T10:00:00Z",
};

/** The panel's parts, drawn plainly so a test reads them without the sheet. */
function plain(parts: ServiceParts) {
  return (
    <div>
      <h1>{parts.title}</h1>
      <div data-testid="meta">{parts.meta}</div>
      <main>{parts.body}</main>
      <footer>{parts.footer}</footer>
    </div>
  );
}

async function show(slug: string, error?: string) {
  const drawn = await ServicePanel({ slug, error, closeHref: "/applications", frame: plain });
  return render(<>{drawn}</>);
}

test("a service's menu opens it, offers the step it owes, and copies its name", () => {
  expect(serviceMenu("github", "configure", "/applications?open=github")).toEqual([
    { label: "Open", open: "/applications?open=github", primary: true },
    "rule",
    { label: "Connect…", open: "/applications?open=github" },
    "rule",
    { label: "Copy name", copy: "github" },
  ]);
  expect(serviceMenu("github", "authenticate", "/x")[2]).toEqual({ label: "Sign in", open: "/x" });
  expect(serviceMenu("github", "ready", "/x")).toHaveLength(4);
});

test("a service nobody installed says it is not installed", async () => {
  answer("GET /services/ghost", json({ detail: "no such service" }, 404));
  await show("ghost");
  expect(screen.getByText("Not installed")).toBeDefined();
  expect(screen.getByText("No service is named ghost.")).toBeDefined();
});

test("a server that fails says the service could not be loaded", async () => {
  answer("GET /services/github", json({ detail: "boom" }, 500));
  await show("github");
  expect(screen.getByText("Couldn’t load this service.")).toBeDefined();
  expect(screen.getByText("boom")).toBeDefined();
});

test("a service not yet connected shows its state, its form, its webhooks and its details", async () => {
  answer("GET /services/github", json(service()));
  answer("GET /services/github/auth/api", json({ id: "a1", service_id: "s1", kind: "api", config: { type: "key", name: "X-Key", allowed_hosts: ["api.github.com"] } }));
  answer("GET /webhooks", json([hook, { ...hook, id: "w2", service_id: "other" }]));
  answer("GET /services", json({ count: 1, total: 1, offset: 0, services: [service({ id: "s2", name: "gitlab", credential: "held" })] }));
  await show("github");
  expect(screen.getByTestId("meta").textContent).toContain("Not connected");
  expect(screen.getByText("Add a credential so the agent can use it.")).toBeDefined();
  expect((screen.getByLabelText(/Header or parameter name/) as HTMLInputElement).value).toBe("X-Key");
  expect(screen.getByText("Share a credential")).toBeDefined();
  expect(screen.getByText("1 registered · 1 live")).toBeDefined();
  expect(screen.getByText("push events")).toBeDefined();
  expect(screen.getAllByText("api.github.com")).toHaveLength(2);
  expect(screen.getByText("https://api.github.com/v3")).toBeDefined();
  expect(screen.getByText("rest · 1.2")).toBeDefined();
  expect(screen.getByRole("button", { name: "Uninstall…" })).toBeDefined();
});

test("reads that fail only empty their part", async () => {
  answer("GET /services/github", json(service({ config: { tool: "" }, auth: null })));
  await show("github", "The vendor said no");
  expect(screen.getByText("Sign-in didn’t finish.")).toBeDefined();
  expect(screen.getByText("The vendor said no")).toBeDefined();
  expect(screen.getAllByText("None").length).toBeGreaterThan(0);
  expect(screen.getByText("No webhooks yet. Ask the agent to listen for one.")).toBeDefined();
  expect(screen.getByTestId("meta").textContent).toContain("service");
});

test("an OAuth app on the row offers the browser sign-in", async () => {
  answer("GET /services/github", json(service({ auth: "oauth", registered: true })));
  answer("GET /services/github/auth/api", json({ id: "a1", service_id: "s1", kind: "api", config: { type: "oauth", grant: "authorization_code", authorize_url: "https://github.com/login/oauth/authorize", allowed_hosts: [] } }));
  await show("github");
  expect(screen.getByRole("button", { name: "Sign in" })).toBeDefined();
});

test("an OAuth app with no sign-in page takes its own token, so no sign-in is offered", async () => {
  answer("GET /services/github", json(service({ auth: "oauth", registered: true, credential: "held" })));
  answer("GET /services/github/auth/api", json({ id: "a1", service_id: "s1", kind: "api", config: { type: "oauth", grant: "client_credentials", authorize_url: null, allowed_hosts: [] } }));
  await show("github");
  expect(screen.queryByRole("button", { name: "Sign in" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Sign in again" })).toBeNull();
});

test("without a frame of its own the panel opens as a sheet, and closing it goes back to the list", async () => {
  answer("GET /services/github", json(service()));
  const drawn = await ServicePanel({ slug: "github", closeHref: "/applications" });
  render(<>{drawn}</>);
  expect(screen.getByRole("dialog")).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  await waitFor(() => expect(router.pushed).toEqual(["/applications"]));
});

test("Uninstall asks first, then removes the service and goes to the list", async () => {
  answer("GET /services/github", json(service()));
  answer("DELETE /api/agent/services/github", json({}));
  await show("github");
  fireEvent.click(screen.getByRole("button", { name: "Uninstall…" }));
  expect(screen.getByText("Uninstall github?")).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Uninstall" }));
  await waitFor(() => expect(router.pushed).toEqual(["/applications"]));
  expect(asked.some((call) => call.method === "DELETE")).toBe(true);
});

test("a refused uninstall closes the question and stays", async () => {
  answer("GET /services/github", json(service()));
  answer("DELETE /api/agent/services/github", json({ error: "busy" }, 409));
  await show("github");
  fireEvent.click(screen.getByRole("button", { name: "Uninstall…" }));
  fireEvent.click(screen.getByRole("button", { name: "Uninstall" }));
  await waitFor(() => expect(asked.some((call) => call.method === "DELETE")).toBe(true));
  await waitFor(() => expect(screen.queryByText("Uninstall github?")).toBeNull());
  expect(router.pushed).toEqual([]);
});
