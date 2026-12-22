// Markdown is drawn in the app's own type: headings a step down, tables, code, pointers as chips, kept files as file links.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { Prose } from "@/components/vasishta/markdown";

test("headings step down one role so an answer never outshouts the page", () => {
  render(<Prose source={"# Title\n\n## Part\n\n### Bit"} />);
  expect(screen.getByRole("heading", { name: "Title" }).className).toContain("type-h2");
  expect(screen.getByRole("heading", { name: "Part" }).className).toContain("type-h3");
  expect(screen.getByRole("heading", { name: "Bit" }).className).toContain("type-h4");
});

test("lists, quotes, rules, code and tables each come out as their element", () => {
  const source = [
    "- one",
    "",
    "1. first",
    "",
    "> said",
    "",
    "---",
    "",
    "Use `ls` here.",
    "",
    "```",
    "echo hi",
    "```",
    "",
    "| a | b |",
    "| - | - |",
    "| 1 | 2 |",
  ].join("\n");
  const { container } = render(<Prose source={source} size="reading" />);
  expect(container.querySelector("ul li")?.textContent).toBe("one");
  expect(container.querySelector("ol li")?.textContent).toBe("first");
  expect(container.querySelector("blockquote")?.textContent?.trim()).toBe("said");
  expect(container.querySelector("hr")).not.toBeNull();
  expect(container.querySelector("p code")?.textContent).toBe("ls");
  expect(container.querySelector("pre code")?.textContent?.trim()).toBe("echo hi");
  expect(screen.getByRole("columnheader", { name: "a" })).toBeDefined();
  expect(screen.getByRole("cell", { name: "2" })).toBeDefined();
  expect(container.firstElementChild?.className).toContain("text-read");
});

test("a link to a kept file goes to the agent's file route inside a chat", () => {
  render(<Prose source="[the report](sandbox:/files/report.pdf)" sessionId="s1" />);
  const link = screen.getByRole("link", { name: "the report" });
  expect(link.getAttribute("href")).toBe("/api/agent/files/report.pdf");
  expect(link.getAttribute("target")).toBe("_blank");
});

test("outside a chat a file path stays as written", () => {
  render(<Prose source="[x](/files/a.txt)" />);
  expect(screen.getByRole("link", { name: "x" }).getAttribute("href")).toBe("/files/a.txt");
});

test("a link to another site opens in a new tab, so the desktop stays", () => {
  render(<Prose source="[docs](https://example.com/docs)" />);
  expect(screen.getByRole("link", { name: "docs" }).getAttribute("target")).toBe("_blank");
});

test("a pointer in the text becomes a chip, but not inside code", () => {
  const { container } = render(<Prose source={"See chat#0123456789ab and `chat#0123456789ab`."} size="answer" />);
  expect(screen.getByRole("link", { name: "chat#0123456789ab" }).getAttribute("href")).toBe("/chat/0123456789ab");
  expect(container.querySelector("code")?.textContent).toBe("chat#0123456789ab");
  expect(container.firstElementChild?.className).toContain("font-prose");
});

test("kept line breaks make each typed line its own line, but not inside a fence", () => {
  const { container } = render(<Prose source={"one\ntwo\n\n```\na\nb\n```"} breaks />);
  expect(container.querySelectorAll("p br").length).toBe(1);
  expect(container.querySelector("pre code")?.textContent).toBe("a\nb\n");
});

test("without kept breaks single newlines join", () => {
  const { container } = render(<Prose source={"one\ntwo"} />);
  expect(container.querySelectorAll("br").length).toBe(0);
});

test("with chips a bare address is drawn as a chip and a named link stays a link", () => {
  render(<Prose source={"https://example.com/a/b/c and [named](https://example.com)"} chips />);
  expect(screen.getByRole("link", { name: "example.com/a/b/…" }).getAttribute("href")).toBe("https://example.com/a/b/c");
  expect(screen.getByRole("link", { name: "named" })).toBeDefined();
});
