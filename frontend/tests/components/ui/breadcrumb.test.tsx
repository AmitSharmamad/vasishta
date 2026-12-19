// A breadcrumb trail: links up, the current page, separators and an ellipsis.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import {
  Breadcrumb,
  BreadcrumbEllipsis,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";

test("a trail shows its links, the current page and its separators", () => {
  render(
    <Breadcrumb>
      <BreadcrumbList>
        <BreadcrumbItem>
          <BreadcrumbLink href="/">Home</BreadcrumbLink>
        </BreadcrumbItem>
        <BreadcrumbSeparator />
        <BreadcrumbItem>
          <BreadcrumbEllipsis />
        </BreadcrumbItem>
        <BreadcrumbSeparator>/</BreadcrumbSeparator>
        <BreadcrumbItem>
          <BreadcrumbLink asChild>
            <a href="/docs">Docs</a>
          </BreadcrumbLink>
        </BreadcrumbItem>
        <BreadcrumbItem>
          <BreadcrumbPage>Install</BreadcrumbPage>
        </BreadcrumbItem>
      </BreadcrumbList>
    </Breadcrumb>,
  );
  expect(screen.getByRole("navigation", { name: "breadcrumb" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Home" }).getAttribute("href")).toBe("/");
  expect(screen.getByRole("link", { name: "Docs" }).getAttribute("data-slot")).toBe("breadcrumb-link");
  expect(screen.getByText("Install").getAttribute("aria-current")).toBe("page");
  expect(screen.getByText("More")).toBeTruthy();
  expect(screen.getByText("/").getAttribute("data-slot")).toBe("breadcrumb-separator");
});
