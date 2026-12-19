// Tabs show the panel of the tab chosen, and switch panels when another tab is picked.
import { expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { Tabs, TabsContent, TabsList, TabsTrigger, tabsListVariants } from "@/components/ui/tabs";

test("picking a tab shows its panel", () => {
  render(
    <Tabs defaultValue="code">
      <TabsList variant="line">
        <TabsTrigger value="code">Code</TabsTrigger>
        <TabsTrigger value="preview">Preview</TabsTrigger>
      </TabsList>
      <TabsContent value="code">The code</TabsContent>
      <TabsContent value="preview">The preview</TabsContent>
    </Tabs>,
  );
  expect(screen.getByRole("tablist").getAttribute("data-variant")).toBe("line");
  expect(screen.getByRole("tabpanel").textContent).toBe("The code");
  const preview = screen.getByRole("tab", { name: "Preview" });
  fireEvent.mouseDown(preview, { button: 0 });
  expect(preview.getAttribute("aria-selected")).toBe("true");
  expect(screen.getByRole("tabpanel").textContent).toBe("The preview");
});

test("tabs stood on their side say so", () => {
  render(
    <Tabs defaultValue="a" orientation="vertical">
      <TabsList>
        <TabsTrigger value="a">A</TabsTrigger>
      </TabsList>
    </Tabs>,
  );
  expect(screen.getByRole("tablist").getAttribute("aria-orientation")).toBe("vertical");
  expect(tabsListVariants({ variant: "default" })).toContain("bg-muted");
});
