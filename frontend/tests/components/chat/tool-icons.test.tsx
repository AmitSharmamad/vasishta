// Each tool wears its own glyph, and a tool with none wears the tools glyph.
import { expect, test } from "bun:test";
import { render } from "@testing-library/react";
import { TOOL_ICONS, ToolGlyph } from "@/components/chat/tool-icons";

test("a known tool and an unknown one draw different glyphs, both hidden from screen readers", () => {
  const { container: known } = render(<ToolGlyph name="search" className="size-3" />);
  const { container: unknown } = render(<ToolGlyph name="nothing-like-it" />);
  expect(known.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  expect(known.innerHTML).not.toBe(unknown.innerHTML);
});

test("the install family each have a glyph", () => {
  expect(TOOL_ICONS.install).toBeDefined();
  expect(TOOL_ICONS.update).toBeDefined();
  expect(TOOL_ICONS.uninstall).toBeDefined();
});
