// The motion atoms: a spinner announced only when it has words, and a number that counts to its value.
import { afterEach, expect, spyOn, test } from "bun:test";
import { render, screen, waitFor } from "@testing-library/react";
import { Count, Working } from "@/components/motion";

const realMatch = window.matchMedia;

afterEach(() => {
  window.matchMedia = realMatch;
});

test("a spinner with a label is announced, one without is decoration", () => {
  render(
    <>
      <Working label="Running" />
      <Working className="extra" />
    </>,
  );
  expect(screen.getByRole("img", { name: "Running" })).toBeTruthy();
  expect(document.querySelector(".extra")?.getAttribute("aria-hidden")).toBe("true");
});

test("a number shows its value at once when mounted", () => {
  render(<Count value={7} format={(n) => `${n} items`} />);
  expect(screen.getByText("7 items")).toBeTruthy();
});

test("a number that arrived live counts up to its value", async () => {
  render(<Count value={10} from={0} />);
  expect(screen.getByText("0")).toBeTruthy();
  await waitFor(() => expect(screen.getByText("10")).toBeTruthy());
});

test("with reduced motion the number changes still", async () => {
  using media = spyOn(window, "matchMedia").mockReturnValue({ matches: true } as MediaQueryList);
  const { rerender } = render(<Count value={1} />);
  rerender(<Count value={2.5} />);
  await waitFor(() => expect(screen.getByText("2.5")).toBeTruthy());
  media.mockRestore();
});
