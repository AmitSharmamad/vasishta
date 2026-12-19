// The search field passes its props to the input and sizes itself small or large.
import { expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { SearchField } from "@/components/app/search-field";

test("a small field takes its props and shows what it is given beside it", () => {
  const typed: string[] = [];
  render(
    <SearchField placeholder="Filter" onChange={(event) => typed.push(event.target.value)}>
      <button type="button">Clear</button>
    </SearchField>,
  );
  const field = screen.getByPlaceholderText("Filter");
  fireEvent.change(field, { target: { value: "cal" } });
  expect(typed).toEqual(["cal"]);
  expect(field.className).toContain("h-8");
  expect(screen.getByRole("button", { name: "Clear" })).toBeTruthy();
});

test("a large field is the tall pill", () => {
  render(<SearchField large placeholder="Search" />);
  expect(screen.getByPlaceholderText("Search").className).toContain("rounded-full");
});
