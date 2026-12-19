// While a page loads, its real title shows over a body shaped like the page it stands in for.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import "@/components/os/apps";
import { Bar, PageSkeleton, SkeletonBody } from "@/components/app/page-skeleton";

function placeholders(container: HTMLElement) {
  return container.querySelectorAll("[data-slot=skeleton]").length;
}

test("a table skeleton shows the title over placeholders", () => {
  const { container } = render(<PageSkeleton title="Benchmarks" />);
  expect(screen.getByRole("heading", { level: 1, name: "Benchmarks" })).toBeTruthy();
  expect(placeholders(container)).toBeGreaterThan(0);
});

test("a toolbar of tabs and chips draws both above the field", () => {
  const { container } = render(<PageSkeleton title="Services" shape="records" toolbar={{ tabs: true, chips: 3 }} />);
  const toolbar = container.querySelector("[data-slot=page-toolbar]") as HTMLElement;
  expect(placeholders(toolbar)).toBe(2 + 1 + 3);
});

test("a toolbar of true is the field alone", () => {
  const { container } = render(<PageSkeleton title="Web" shape="list" toolbar />);
  const toolbar = container.querySelector("[data-slot=page-toolbar]") as HTMLElement;
  expect(placeholders(toolbar)).toBe(1);
});

test("an events skeleton shows a fact line under the title and the way back", () => {
  const { container } = render(<PageSkeleton title="Timer" shape="events" back={{ href: "/timers", label: "Timers" }} />);
  expect(screen.getByRole("link", { name: "Timers" })).toBeTruthy();
  expect(container.querySelector("[data-slot=page-meta]")).toBeTruthy();
});

test("a chat skeleton is the compact, wide frame", () => {
  render(<PageSkeleton title="New chat" shape="chat" />);
  expect(screen.getByRole("main").getAttribute("data-width")).toBe("wide");
  expect(screen.getByRole("heading", { level: 1, name: "New chat" }).className).toContain("type-h4");
});

test("every shape's body draws placeholders", () => {
  const shapes = ["records", "settings", "events", "table", "list", "detail", "chat"] as const;
  for (const shape of shapes) {
    const { container, unmount } = render(<SkeletonBody shape={shape} />);
    expect(placeholders(container)).toBeGreaterThan(0);
    unmount();
  }
});

test("a bar is a hidden inline placeholder", () => {
  const { container } = render(<Bar className="w-10" />);
  const bar = container.firstElementChild as HTMLElement;
  expect(bar.tagName).toBe("SPAN");
  expect(bar.getAttribute("aria-hidden")).toBe("true");
});
