// Which model the next turn asks for: a plain label with nothing to switch to, a menu by provider otherwise.
import { expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { ModelPicker } from "@/components/chat/model-picker";

const STARTUP = "openrouter:deepseek/deepseek-v4";

function openMenu() {
  const trigger = screen.getByRole("button");
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: "mouse" });
}

test("no models known draws nothing", () => {
  const { container } = render(<ModelPicker models={null} value={null} onChange={() => {}} disabled={false} />);
  expect(container.innerHTML).toBe("");
});

test("only the startup model shows as a plain label", () => {
  render(<ModelPicker models={{ startup: STARTUP, switchable: [STARTUP], window: 128000 }} value={null} onChange={() => {}} disabled={false} />);
  expect(screen.getByText("deepseek-v4")).toBeTruthy();
  expect(screen.queryByRole("button")).toBeNull();
});

test("the menu groups models by provider and a pick is sent", () => {
  const picked: (string | null)[] = [];
  render(
    <ModelPicker
      models={{ startup: STARTUP, switchable: [STARTUP, "anthropic:claude-opus", "openrouter:qwen/qwen3"], window: 128000 }}
      value={null}
      onChange={(spec) => picked.push(spec)}
      disabled={false}
    />,
  );
  openMenu();
  expect(screen.getByText("anthropic")).toBeTruthy();
  expect(screen.getByText("openrouter")).toBeTruthy();
  fireEvent.click(screen.getByRole("menuitemradio", { name: "claude-opus" }));
  expect(picked).toEqual(["anthropic:claude-opus"]);
});

test("picking the startup model sends null, and a remembered spec no longer listed still shows", () => {
  const picked: (string | null)[] = [];
  render(
    <ModelPicker
      models={{ startup: STARTUP, switchable: [STARTUP], window: 128000 }}
      value="gone-model"
      onChange={(spec) => picked.push(spec)}
      disabled={false}
    />,
  );
  expect(screen.getByRole("button").textContent).toBe("gone-model");
  openMenu();
  expect(screen.getByText("other")).toBeTruthy();
  fireEvent.click(screen.getByRole("menuitemradio", { name: "deepseek-v4" }));
  expect(picked).toEqual([null]);
});
