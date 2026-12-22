// Each tool wears its own glyph, a tool with none the tools glyph, and a call the logo of the one service it goes to.
import { expect, test } from "bun:test";
import { render } from "@testing-library/react";
import { CallGlyph, TOOL_ICONS, ToolGlyph } from "@/components/chat/tool-icons";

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

function drawing(name: string, args: unknown): string {
  return render(<CallGlyph name={name} args={args} />).container.innerHTML;
}

test("a call to a service wears that service's logo, whichever tool carries it", () => {
  const github = drawing("rest", { service: "github", method: "GET" });
  expect(drawing("search", { services: ["github"], query: "issues" })).toBe(github);
  expect(github).not.toBe(drawing("rest", { service: "stripe", method: "GET" }));
});

test("a call to several services, or to none, wears its tool's glyph", () => {
  expect(drawing("search", { services: ["github", "stripe"] })).toBe(drawing("search", {}));
  expect(drawing("bash", { script: "ls" })).toContain("lucide-square-terminal");
});
