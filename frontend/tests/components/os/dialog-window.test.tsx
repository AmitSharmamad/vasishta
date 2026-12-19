// The desktop's dialog frame: a title, the question, what it holds, its buttons, and Hide and Close.
import { expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { DialogWindow } from "@/components/os/dialog-window";

test("the dialog says its title and question, and holds its body and foot", () => {
  render(
    <DialogWindow title="Install services" mark="M" head="Install github?" sub="You can remove it later." onHide={() => {}} foot={<button type="button">Install</button>}>
      <p>github</p>
    </DialogWindow>,
  );
  expect(screen.getByRole("dialog", { name: "Install services" })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Install github?" })).toBeTruthy();
  expect(screen.getByText("You can remove it later.")).toBeTruthy();
  expect(screen.getByText("github")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Install" })).toBeTruthy();
});

test("with no Close of its own, Close hides", () => {
  const pressed: string[] = [];
  render(<DialogWindow title="T" mark="M" head="H" onHide={() => pressed.push("hide")} foot={null} />);
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  fireEvent.click(screen.getByRole("button", { name: "Hide" }));
  expect(pressed).toEqual(["hide", "hide"]);
});

test("Close does its own thing, and cannot be pressed while closes is false", () => {
  const pressed: string[] = [];
  const { rerender } = render(<DialogWindow title="T" mark="M" head="H" onHide={() => {}} onClose={() => pressed.push("close")} closes={false} foot={null} />);
  expect(screen.getByRole("button", { name: "Close" }).hasAttribute("disabled")).toBe(true);
  rerender(<DialogWindow title="T" mark="M" head="H" onHide={() => {}} onClose={() => pressed.push("close")} foot={null} />);
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(pressed).toEqual(["close"]);
});
