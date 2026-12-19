// A row list frames its rows, as a numbered list when ranked, with head and foot bands only when asked.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { RowItem, RowList } from "@/components/app/row-list";

test("a ranked list with a head and a foot shows them around an ordered list", () => {
  const { container } = render(
    <RowList ordered title="Results" meta="2 hits" actions={<button type="button">Clear</button>} footer="End of results">
      <RowItem>First</RowItem>
      <RowItem>Second</RowItem>
    </RowList>,
  );
  expect(screen.getByRole("heading", { name: "Results" })).toBeTruthy();
  expect(screen.getByText("2 hits")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Clear" })).toBeTruthy();
  expect(screen.getByText("End of results")).toBeTruthy();
  expect(container.querySelector("ol")?.children.length).toBe(2);
});

test("a plain list is unordered and has no head band", () => {
  const { container } = render(
    <RowList>
      <RowItem data-testid="row">Only</RowItem>
    </RowList>,
  );
  expect(container.querySelector("ul")).toBeTruthy();
  expect(screen.queryByRole("heading")).toBeNull();
  expect(screen.getByTestId("row").tagName).toBe("LI");
});
