// A select shows its choice, opens its list of options in groups, and reports the one picked.
import { beforeEach, expect, mock, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

beforeEach(() => {
  if (globalThis.ResizeObserver === undefined) {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
  if (Element.prototype.hasPointerCapture === undefined) {
    Element.prototype.hasPointerCapture = () => false;
  }
  if (Element.prototype.scrollIntoView === undefined) {
    Element.prototype.scrollIntoView = () => {};
  }
});

function renderSelect(onValueChange: (value: string) => void, position: "item-aligned" | "popper") {
  render(
    <Select defaultOpen defaultValue="claude" onValueChange={onValueChange}>
      <SelectTrigger size="sm" aria-label="Model">
        <SelectValue placeholder="Pick a model" />
      </SelectTrigger>
      <SelectContent position={position}>
        <SelectGroup>
          <SelectLabel>Hosted</SelectLabel>
          <SelectItem value="claude">Claude</SelectItem>
          <SelectItem value="deepseek">DeepSeek</SelectItem>
        </SelectGroup>
        <SelectSeparator />
        <SelectItem value="local">Local</SelectItem>
      </SelectContent>
    </Select>,
  );
}

test("an open select lists its options in a group, the current one chosen", () => {
  renderSelect(() => {}, "item-aligned");
  expect(screen.getByRole("listbox")).toBeTruthy();
  expect(screen.getByText("Hosted").getAttribute("data-slot")).toBe("select-label");
  expect(screen.getByRole("option", { name: "Claude" }).getAttribute("aria-selected")).toBe("true");
  expect(screen.getByRole("option", { name: "Local" })).toBeTruthy();
});

test("picking an option reports its value and shows it on the trigger", () => {
  const picked = mock((value: string) => value);
  renderSelect(picked, "popper");
  fireEvent.keyDown(screen.getByRole("option", { name: "DeepSeek" }), { key: "Enter" });
  expect(picked).toHaveBeenCalledWith("deepseek");
  const trigger = screen.getByRole("combobox", { name: "Model" });
  expect(trigger.getAttribute("data-size")).toBe("sm");
  expect(trigger.textContent).toContain("DeepSeek");
});
