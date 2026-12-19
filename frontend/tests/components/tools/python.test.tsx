// The Python tool page: a code cell, its output, and the files the run writes.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { PythonTool } from "@/components/tools/python";

test("the python page offers a code cell and Run, with output and files below", () => {
  render(<PythonTool />);
  expect(screen.getByRole("textbox", { name: "Code" }).getAttribute("placeholder")).toBe('print("hello")');
  expect(screen.getByRole("button", { name: "Run" })).toBeTruthy();
  expect(screen.getByText("Output appears here.")).toBeTruthy();
  expect(screen.getByText("Files the code saves to $OUT show up here.")).toBeTruthy();
});
