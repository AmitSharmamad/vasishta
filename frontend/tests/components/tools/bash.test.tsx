// The Bash tool page: a script box in the sandbox with no network, a Run button, and where files appear.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { BashTool } from "@/components/tools/bash";

test("the bash page offers a script, Run, and a folder to mount", () => {
  render(<BashTool />);
  expect(screen.getByRole("textbox", { name: "Script" }).getAttribute("placeholder")).toBe("ls /host");
  expect(screen.getByRole("button", { name: "Run" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Mount a folder" })).toBeTruthy();
  expect(screen.getByText("in the sandbox · no network")).toBeTruthy();
  expect(screen.getByText("Files the script saves to $OUT show up here.")).toBeTruthy();
});
