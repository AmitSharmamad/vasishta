// A panel is the framed surface that holds what it is given.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { Panel } from "@/components/app/panel";

test("a panel holds its children on the framed surface", () => {
  render(<Panel className="extra">A form</Panel>);
  const panel = screen.getByText("A form");
  expect(panel.getAttribute("data-slot")).toBe("panel");
  expect(panel.className).toContain("extra");
});
