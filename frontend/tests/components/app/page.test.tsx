// The page frame: a header with the way back, an eyebrow, the title, a record's facts, actions and a toolbar; a body; titled sections.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import "@/components/os/apps";
import { Page, PageBody, PageHeader, PageSection } from "@/components/app/page";
import { routerState } from "../../next";

test("a full header shows every part it is given", () => {
  render(
    <Page>
      <PageHeader
        back={{ href: "/webhooks", label: "Webhooks" }}
        eyebrow="Webhook"
        title="Payments"
        meta="Stripe · 12 events"
        actions={<button type="button">Delete</button>}
        toolbar={<input placeholder="Filter" />}
      />
      <PageBody>Body text</PageBody>
    </Page>,
  );
  expect(screen.getByRole("main").getAttribute("data-width")).toBe("default");
  expect(screen.getByRole("link", { name: "Webhooks" }).getAttribute("href")).toBe("/webhooks");
  expect(screen.getByText("Webhook")).toBeTruthy();
  expect(screen.getByRole("heading", { level: 1, name: "Payments" })).toBeTruthy();
  expect(screen.getByText("Stripe · 12 events")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Delete" })).toBeTruthy();
  expect(screen.getByPlaceholderText("Filter")).toBeTruthy();
  expect(screen.getByRole("banner").hasAttribute("data-toolbar")).toBe(true);
  expect(screen.getByText("Body text").className).toContain("page-enter");
});

test("a compact header with only a title draws no back link, meta or toolbar", () => {
  render(
    <Page width="wide">
      <PageHeader compact title="Chat" />
      <PageBody width="wide" enter={false}>
        Talk
      </PageBody>
    </Page>,
  );
  expect(screen.getByRole("main").getAttribute("data-width")).toBe("wide");
  expect(screen.getByRole("heading", { level: 1, name: "Chat" }).className).toContain("type-h4");
  expect(screen.queryByRole("link")).toBeNull();
  expect(screen.getByRole("banner").hasAttribute("data-toolbar")).toBe(false);
  expect(screen.getByText("Talk").className).not.toContain("page-enter");
});

test("a header on a settings page carries the settings tabs", () => {
  routerState.pathname = "/admin/settings";
  render(<PageHeader title="Settings" />);
  expect(screen.getByRole("navigation", { name: "Settings" })).toBeTruthy();
});

test("a section shows its title, line and actions over its content", () => {
  render(
    <PageSection id="keys" title="Keys" description="Where keys live." actions={<button type="button">Add</button>}>
      <p>Content</p>
    </PageSection>,
  );
  expect(screen.getByRole("heading", { level: 2, name: "Keys" })).toBeTruthy();
  expect(screen.getByText("Where keys live.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Add" })).toBeTruthy();
});

test("a section with actions but no title draws only the actions", () => {
  render(
    <PageSection actions={<button type="button">Add</button>}>
      <p>Content</p>
    </PageSection>,
  );
  expect(screen.queryByRole("heading")).toBeNull();
  expect(screen.getByRole("button", { name: "Add" })).toBeTruthy();
});

test("a bare section holds only its content", () => {
  const { container } = render(
    <PageSection>
      <p>Content</p>
    </PageSection>,
  );
  expect(container.querySelector("section")?.children.length).toBe(1);
});
