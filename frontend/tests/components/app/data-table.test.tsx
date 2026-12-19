// The one table frame: a head band and a foot band only when asked, rows that open records, group breaks and the empty value.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { DataTable, GroupRow, Nil, RowLink, LINK_ROW } from "@/components/app/data-table";
import { TableBody, TableCell, TableRow } from "@/components/ui/table";

test("a table with a title, a count, actions and a footer shows all four around its rows", () => {
  render(
    <DataTable title="Runs" meta="3 runs" actions={<button type="button">Export</button>} footer="Page 1">
      <TableBody>
        <GroupRow colSpan={2} meta="2 runs">
          Today
        </GroupRow>
        <TableRow className={LINK_ROW}>
          <TableCell>
            <RowLink href="/runs/1">First run</RowLink>
          </TableCell>
          <TableCell>
            <Nil />
          </TableCell>
        </TableRow>
      </TableBody>
    </DataTable>,
  );
  expect(screen.getByRole("heading", { name: "Runs" })).toBeTruthy();
  expect(screen.getByText("3 runs")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Export" })).toBeTruthy();
  expect(screen.getByText("Page 1")).toBeTruthy();
  expect(screen.getByText("Today").getAttribute("colspan")).toBe("2");
  expect(screen.getByText("2 runs")).toBeTruthy();
  expect(screen.getByRole("link", { name: "First run" }).getAttribute("href")).toBe("/runs/1");
  expect(screen.getByText("—")).toBeTruthy();
});

test("a bare table draws neither a head band nor a foot band", () => {
  const { container } = render(
    <DataTable density="compact">
      <TableBody>
        <TableRow>
          <TableCell>Only row</TableCell>
        </TableRow>
      </TableBody>
    </DataTable>,
  );
  const frame = container.querySelector("[data-slot=data-table]") as HTMLElement;
  expect(frame.className).toContain("[&_td]:h-9");
  expect(screen.queryByRole("heading")).toBeNull();
  expect(frame.children.length).toBe(1);
});

test("a group row without a count shows only its label", () => {
  render(
    <table>
      <tbody>
        <GroupRow colSpan={3}>Yesterday</GroupRow>
      </tbody>
    </table>,
  );
  expect(screen.getByText("Yesterday").children.length).toBe(0);
});
