// A table's parts render as the table elements they name.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { Table, TableBody, TableCaption, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";

test("a table shows its caption, head, rows and foot", () => {
  render(
    <Table>
      <TableCaption>Runs this week</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>Name</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow>
          <TableCell>First</TableCell>
        </TableRow>
      </TableBody>
      <TableFooter>
        <TableRow>
          <TableCell>Total 1</TableCell>
        </TableRow>
      </TableFooter>
    </Table>,
  );
  const table = screen.getByRole("table", { name: "Runs this week" });
  expect(table.parentElement?.getAttribute("data-slot")).toBe("table-container");
  expect(screen.getByRole("columnheader", { name: "Name" })).toBeTruthy();
  expect(screen.getByRole("cell", { name: "First" })).toBeTruthy();
  expect(screen.getByText("Total 1").closest("tfoot")).toBeTruthy();
});
