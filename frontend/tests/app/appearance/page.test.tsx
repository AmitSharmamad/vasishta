// The Appearance page holds this browser's look.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import AppearancePage from "@/app/appearance/page";

test("the page is titled Appearance and says its changes apply at once", () => {
  render(<AppearancePage />);
  expect(screen.getAllByText("Appearance").length).toBeGreaterThan(0);
  expect(screen.getByText("Changes apply at once on every open page.")).toBeTruthy();
});
