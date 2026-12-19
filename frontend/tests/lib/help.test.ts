// The Manual read from docs/manual: one book, its sections and folders in the site's order, every page by its address.
import { expect, test } from "bun:test";
import { readHelp, type HelpNode } from "@/lib/help";

function kinds(nodes: HelpNode[]): string[] {
  return nodes.map((node) => node.kind);
}

test("the manual is one book whose front page comes first, then its sections", async () => {
  const help = await readHelp();
  const book = help!.books[0]!;
  expect(book.slug).toBe("manual");
  expect(book.title).toBe("Manual");
  expect(book.nav[0]).toEqual({ kind: "page", slug: "manual", title: "Manual" });
  expect(book.nav[1]).toEqual({ kind: "section", title: "Instructions" });
  expect(kinds(book.nav)).toContain("folder");
});

test("every page is kept by its address with its title, line and Markdown, frontmatter taken off", async () => {
  const help = await readHelp();
  const front = help!.pages.manual!;
  expect(front.description).toBe("Every tool the agent has, and what it is told.");
  expect(front.body.startsWith("---")).toBe(false);
  const folder = help!.books[0]!.nav.find((node) => node.kind === "folder");
  expect(folder?.kind === "folder" && folder.children.length > 0).toBe(true);
});

test("a second read within the minute is the same one", async () => {
  expect(await readHelp()).toBe(await readHelp());
});
