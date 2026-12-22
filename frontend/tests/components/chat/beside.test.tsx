// The pane beside the talk names what it holds, widens over the talk, and closes.
import { expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { Beside } from "@/components/chat/beside";

test("its bar widens it and closes it", () => {
  const pressed: string[] = [];
  render(
    <Beside label="Forked chat" title="Forked chat" covers={false} onWiden={() => pressed.push("widen")} onClose={() => pressed.push("close")}>
      <p>its talk</p>
    </Beside>,
  );
  expect(screen.getByRole("region", { name: "Forked chat" }).textContent).toContain("its talk");
  fireEvent.click(screen.getByRole("button", { name: "Whole width" }));
  fireEvent.click(screen.getByRole("button", { name: "Close Forked chat" }));
  expect(pressed).toEqual(["widen", "close"]);
});

test("over the talk it offers the way back; with no room beside the talk, only the close", () => {
  const { rerender } = render(<Beside label="Forked chat" title="" covers onWiden={() => {}} onClose={() => {}}>{null}</Beside>);
  expect(screen.getByRole("button", { name: "Back beside the chat" })).toBeTruthy();
  rerender(<Beside label="Forked chat" title="" covers onClose={() => {}}>{null}</Beside>);
  expect(screen.getAllByRole("button").length).toBe(1);
});
