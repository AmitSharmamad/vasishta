// The window switcher: every window as a choice, the one picked lit.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { Icons } from "@/lib/icons";
import { Switcher } from "@/components/os/switcher";

test("each window is an option, the one at the pointer selected", () => {
  const choices = [
    { key: "1", title: "Memories", app: "memories", Icon: Icons.Memory },
    { key: "2", title: "Clock", app: "clock", Icon: Icons.Timer },
  ];
  render(<Switcher choices={choices} at={1} />);
  const options = screen.getAllByRole("option");
  expect(options.map((option) => option.textContent)).toEqual(["Memories", "Clock"]);
  expect(options[1]!.getAttribute("aria-selected")).toBe("true");
  expect(options[0]!.getAttribute("aria-selected")).toBe("false");
});
