// One tool's page by its name: the tool under the shared header, and an unknown name is not found.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { isValidElement } from "react";
import ToolPage, { generateMetadata, generateStaticParams } from "@/app/tools/[tool]/page";

test("each tool has a page", () => {
  expect(generateStaticParams().map((one) => one.tool)).toContain("rest");
});

test("a tool's page is titled for it", async () => {
  expect((await generateMetadata({ params: Promise.resolve({ tool: "bash" }) })).title).toEndWith("· Tools · Vasishta");
  expect(await generateMetadata({ params: Promise.resolve({ tool: "nope" }) })).toEqual({});
  expect(isValidElement(await ToolPage({ params: Promise.resolve({ tool: "bash" }) }))).toBe(true);
});

test("an unknown tool is not found", async () => {
  await expect(ToolPage({ params: Promise.resolve({ tool: "nope" }) })).rejects.toThrow("not found");
});
