// A slider's thumb carries its name and moves with the arrow keys.
import { beforeEach, expect, mock, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { Slider } from "@/components/ui/slider";

beforeEach(() => {
  if (globalThis.ResizeObserver === undefined) {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

test("an arrow key steps the thumb by the step", () => {
  const changed = mock((values: number[]) => values);
  render(<Slider defaultValue={[40]} max={100} step={10} onValueChange={changed} />);
  const thumb = screen.getByRole("slider");
  expect(thumb.getAttribute("aria-valuenow")).toBe("40");
  fireEvent.keyDown(thumb, { key: "ArrowRight" });
  expect(changed).toHaveBeenCalledWith([50]);
});

test("the slider's name goes on its thumb", () => {
  render(<Slider aria-label="Volume" defaultValue={[10]} />);
  expect(screen.getByRole("slider", { name: "Volume" })).toBeTruthy();
});
