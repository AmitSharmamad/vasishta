// The services page: every installed service with where it stands, filtered and paged by its address.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { answer, json } from "../../fetch";
import ServicesPage from "@/app/services/page";

function service(name: string, auth: string | null, credential = "missing", registered = true) {
  return { id: name, name, auth, registered, credential, expires_at: null, state: "current", installed_at: "", config: { tool: "rest", url: `https://${name}.example.com/api` } };
}

async function page(search: Record<string, string> = {}) {
  render(await ServicesPage({ searchParams: Promise.resolve(search) }));
}

test("each service shows its kind, sign-in and host, and the step it owes", async () => {
  answer("/services", json({ services: [service("github", "oauth", "held"), service("slack", "key"), service("wiki", null)] }));
  await page();
  expect(screen.getByText("rest · key · slack.example.com")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Connect" }).getAttribute("href")).toBe("/services?open=slack");
});

test("the filter and the chip narrow the list", async () => {
  answer("/services", json({ services: [service("github", "oauth", "held"), service("slack", "key")] }));
  await page({ q: "slack", show: "needs" });
  expect(screen.queryByText("github")).toBeNull();
  expect(screen.getAllByText("slack").length).toBeGreaterThan(0);
});

test("nothing matching says so and offers to clear the filters", async () => {
  answer("/services", json({ services: [service("github", "oauth", "held")] }));
  await page({ q: "zebra" });
  expect(screen.getByText("zebra")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Clear filters" }).getAttribute("href")).toBe("/services");
});

test("nothing installed asks the agent to install a service", async () => {
  answer("/services", json({ services: [] }));
  await page({ show: "bogus" });
  expect(screen.getByText("Nothing is installed yet. Ask the agent to install a service.")).toBeTruthy();
});

test("a server that does not answer shows the error and a retry", async () => {
  answer("/services", json({ detail: "the database is down" }, 500));
  await page();
  expect(screen.getByText("Couldn’t load your services.")).toBeTruthy();
  expect(screen.getByText("the database is down")).toBeTruthy();
});
