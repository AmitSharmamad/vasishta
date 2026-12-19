// The services filter puts its words in the address, keeps the list's other choices, and clears to the bare list.
import { expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { ServiceFilter } from "@/components/vasishta/service-filter";
import { router } from "../../next";

test("a submit puts the trimmed words in the address", () => {
  render(<ServiceFilter />);
  fireEvent.change(screen.getByRole("textbox", { name: "Filter services" }), { target: { value: "  git " } });
  fireEvent.submit(screen.getByRole("search"));
  expect(router.pushed).toEqual(["/services?q=git"]);
});

test("the list's other choices ride along", () => {
  render(<ServiceFilter base="/applications" keep={{ show: "needs" }} label="Filter apps" initial="slack" />);
  fireEvent.submit(screen.getByRole("search"));
  expect(router.pushed).toEqual(["/applications?show=needs&q=slack"]);
});

test("Clear filter empties the field and goes to the bare list", () => {
  render(<ServiceFilter initial="git" />);
  fireEvent.click(screen.getByRole("button", { name: "Clear filter" }));
  expect((screen.getByRole("textbox", { name: "Filter services" }) as HTMLInputElement).value).toBe("");
  expect(router.pushed).toEqual(["/services"]);
  expect(screen.queryByRole("button", { name: "Clear filter" })).toBeNull();
});
