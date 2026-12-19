// The not-found page says the page does not exist and offers two ways on.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import NotFound from "@/app/not-found";

test("the page offers home and the services", () => {
  render(<NotFound />);
  expect(screen.getByText("This page doesn’t exist.")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Go home" }).getAttribute("href")).toBe("/");
  expect(screen.getByRole("link", { name: "Browse services" }).getAttribute("href")).toBe("/applications");
});
