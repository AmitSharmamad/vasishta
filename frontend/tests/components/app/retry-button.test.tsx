// Try again asks the server to read the page again.
import { expect, spyOn, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { RetryButton } from "@/components/app/retry-button";
import { router } from "../../next";

test("a click on Try again refreshes the page", () => {
  const refresh = spyOn(router, "refresh");
  render(<RetryButton />);
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(refresh).toHaveBeenCalledTimes(1);
  refresh.mockRestore();
});
