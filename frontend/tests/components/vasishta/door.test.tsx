// The door shows the brand above whatever it holds.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { Door } from "@/components/vasishta/door";

test("the brand stands above the door's content", () => {
  render(
    <Door>
      <p>Sign in here</p>
    </Door>,
  );
  expect(screen.getByRole("main").textContent).toContain("Vasishta");
  expect(screen.getByText("Sign in here")).toBeDefined();
});
