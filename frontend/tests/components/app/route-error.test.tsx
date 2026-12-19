// A page that threw shows its frame, one plain sentence of what went wrong, and a retry.
import { afterEach, beforeEach, expect, mock, spyOn, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import "@/components/os/apps";
import { RouteError } from "@/components/app/route-error";

let logged: ReturnType<typeof spyOn>;

beforeEach(() => {
  logged = spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  logged.mockRestore();
});

test("the error's message and id are shown, it is logged, and Try again resets", () => {
  const reset = mock(() => {});
  const error = Object.assign(new Error("Database is down"), { digest: "abc123" });
  render(<RouteError title="Timers" error={error} reset={reset} />);
  expect(screen.getByRole("heading", { level: 1, name: "Timers" })).toBeTruthy();
  expect(screen.getByText("Something went wrong.")).toBeTruthy();
  expect(screen.getByText("Database is down")).toBeTruthy();
  expect(screen.getByText("Error ID abc123")).toBeTruthy();
  expect(logged).toHaveBeenCalledWith(error);
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(reset).toHaveBeenCalledTimes(1);
});

test("an error with no message or id falls back to plain words", () => {
  render(<RouteError title="Timers" error={new Error("")} reset={() => {}} />);
  expect(screen.getByText("The page couldn’t load.")).toBeTruthy();
  expect(screen.getByText("Try again. If it keeps happening, check the server logs.")).toBeTruthy();
});
