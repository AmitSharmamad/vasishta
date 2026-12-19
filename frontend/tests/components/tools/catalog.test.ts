// The tool catalog: the seven tools in the order a call travels, each found by its name.
import { expect, test } from "bun:test";
import { TOOLS, toolNamed } from "@/components/tools/catalog";

test("the catalog lists the seven tools in order", () => {
  expect(TOOLS.map((tool) => tool.name)).toEqual(["install", "update", "uninstall", "rest", "webhook", "bash", "python"]);
});

test("a tool is found by its name, an unknown name finds nothing", () => {
  expect(toolNamed("rest")?.title).toBe("REST");
  expect(toolNamed("ftp")).toBeUndefined();
});
