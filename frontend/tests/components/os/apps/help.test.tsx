// The Manual draws its index, a topic, an article and a search from the window's address, and every click moves that address.
import { expect, test } from "bun:test";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { HelpApp } from "@/components/os/apps/help";
import type { Help, HelpPage } from "@/lib/help";
import { router, routerState } from "../../../next";

function page(slug: string, title: string, body = "", description = ""): HelpPage {
  return { slug, title, description, body };
}

const HELP: Help = {
  books: [
    {
      slug: "manual",
      title: "The Manual",
      description: "",
      nav: [
        { kind: "page", slug: "manual/start", title: "Start here" },
        { kind: "page", slug: "manual/second", title: "Second steps" },
        { kind: "section", title: "Kernel" },
        {
          kind: "folder",
          slug: "manual/memory",
          name: "memory",
          title: "Memory",
          description: "What the agent keeps.",
          children: [
            { kind: "page", slug: "manual/memory/facts", title: "Facts" },
            { kind: "page", slug: "manual/memory/rules", title: "Rules" },
          ],
        },
        {
          kind: "folder",
          slug: null,
          name: "window",
          title: "Window",
          description: "",
          children: [{ kind: "page", slug: "manual/window/fold", title: "Fold" }],
        },
        { kind: "section", title: "Nothing under it" },
      ],
    },
    {
      slug: "other",
      title: "Other book",
      description: "",
      nav: [
        { kind: "section", title: "Extra" },
        { kind: "folder", slug: null, name: "extra", title: "Extras", description: "", children: [{ kind: "page", slug: "other/extra/one", title: "Extra facts" }] },
      ],
    },
  ],
  pages: {
    manual: page("manual", "The Manual", "Read [the facts](memory/facts.md) first, or [elsewhere](https://example.com).", "Every tool the agent has."),
    "manual/start": page("manual/start", "Start here", "## First\nOne.\n\n## Then\nTwo.", "Where to begin."),
    "manual/second": page("manual/second", "Second steps"),
    "manual/memory": page("manual/memory", "Memory", "All about memory."),
    "manual/memory/facts": page("manual/memory/facts", "Facts", "## Keeping a fact\nSee [the rules](rules.md).", "How facts are kept."),
    "manual/memory/rules": page("manual/memory/rules", "Rules", "Rules body.", "The pinned rule."),
    "manual/window/fold": page("manual/window/fold", "Fold", "Folding."),
    "other/extra/one": page("other/extra/one", "Extra facts", "More facts."),
  },
};

test("with no manual it says the manual is not here", () => {
  render(<HelpApp help={null} />);
  expect(screen.getByText("The manual isn’t here")).toBeTruthy();
});

test("the index shows the parts as tiles under their sections, and the index page under them", () => {
  render(<HelpApp help={HELP} />);
  expect(screen.getByRole("heading", { level: 1, name: "The Manual" })).toBeTruthy();
  expect(screen.getByText("Every tool the agent has.")).toBeTruthy();
  expect(screen.getByText("Facts · Rules")).toBeTruthy();
  expect(screen.queryByText("Nothing under it")).toBeNull();
  const places = screen.getByRole("navigation", { name: "Manual" });
  expect(within(places).getByRole("button", { name: "Index" }).getAttribute("aria-current")).toBe("page");
});

test("a tile opens its topic, by its folder's page or by its name", () => {
  render(<HelpApp help={HELP} />);
  fireEvent.click(screen.getByRole("button", { name: /Memory\s*Facts · Rules/ }));
  fireEvent.click(screen.getByRole("button", { name: /Window\s*Fold/ }));
  expect(router.pushed).toEqual(["/?topic=manual%2Fmemory", "/?topic=manual%2Fwindow"]);
});

test("a link in a page to another page of the manual opens it here", () => {
  render(<HelpApp help={HELP} />);
  fireEvent.click(screen.getByRole("link", { name: "the facts" }));
  // The test page would follow a link off the manual; the browser's own following is not under test.
  const stay = (event: Event) => event.preventDefault();
  window.addEventListener("click", stay, true);
  fireEvent.click(screen.getByRole("link", { name: "elsewhere" }));
  window.removeEventListener("click", stay, true);
  expect(router.pushed).toEqual(["/?page=manual%2Fmemory%2Ffacts"]);
  expect(window.location.href).toBe("http://localhost:3000/");
});

test("the index search lists the pages that hold the words, grouped by part", () => {
  render(<HelpApp help={HELP} />);
  fireEvent.change(screen.getByRole("searchbox", { name: "Search the manual" }), { target: { value: "fact" } });
  expect(screen.getByRole("status").textContent).toBe("2 results for “fact”");
  expect(screen.getByRole("heading", { name: "Memory" })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Other book · Extras" })).toBeTruthy();
  expect(screen.getByText("In “Keeping a fact”")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /Extra facts/ }));
  expect(router.pushed).toEqual(["/?page=other%2Fextra%2Fone"]);
});

test("a search that matches nothing says so, and the pages before the first part group as Index", () => {
  render(<HelpApp help={HELP} />);
  const field = screen.getByRole("searchbox", { name: "Search the manual" });
  fireEvent.change(field, { target: { value: "zzz" } });
  expect(screen.getByRole("status").textContent).toBe("Nothing matches “zzz”.");
  fireEvent.change(field, { target: { value: "begin" } });
  expect(screen.getByRole("heading", { name: "Index" })).toBeTruthy();
});

test("a topic lists its own page first, then its pages with their lines", () => {
  routerState.search = "topic=manual/memory";
  render(<HelpApp help={HELP} />);
  expect(screen.getByRole("heading", { level: 1, name: "Memory" })).toBeTruthy();
  expect(screen.getByText("What the agent keeps.")).toBeTruthy();
  expect(screen.getByText("About memory")).toBeTruthy();
  expect(screen.getByText("The pinned rule.")).toBeTruthy();
  const places = screen.getByRole("navigation", { name: "Manual" });
  expect(within(places).getByRole("button", { name: "Memory" }).getAttribute("aria-current")).toBe("page");
  fireEvent.click(screen.getByRole("button", { name: /Rules/ }));
  expect(router.pushed).toEqual(["/?page=manual%2Fmemory%2Frules"]);
});

test("a topic with no page of its own is found by its name", () => {
  routerState.search = "topic=manual/window";
  render(<HelpApp help={HELP} />);
  expect(screen.getByRole("heading", { level: 1, name: "Window" })).toBeTruthy();
  expect(screen.queryByText("About window")).toBeNull();
});

test("an article shows its part above the title, the next page below, and a link beside it opens", () => {
  routerState.search = "page=manual/memory/facts";
  render(<HelpApp help={HELP} />);
  expect(screen.getByRole("heading", { level: 1, name: "Facts" })).toBeTruthy();
  const backToPart = screen.getAllByRole("button", { name: "Memory" }).at(-1)!;
  fireEvent.click(backToPart);
  fireEvent.click(screen.getByRole("button", { name: /Next in Memory\s*Rules/ }));
  fireEvent.click(screen.getByRole("link", { name: "the rules" }));
  fireEvent.click(screen.getByRole("button", { name: "The Manual" }));
  expect(router.pushed).toEqual(["/?topic=manual%2Fmemory", "/?page=manual%2Fmemory%2Frules", "/?page=manual%2Fmemory%2Frules", "/"]);
});

test("a page before the parts offers the next one, and On this page jumps to a heading", () => {
  routerState.search = "page=manual/start";
  render(<HelpApp help={HELP} />);
  expect(screen.getByRole("button", { name: /^Next\s*Second steps/ })).toBeTruthy();
  const onPage = screen.getByRole("navigation", { name: "On this page" });
  const heading = screen.getByRole("heading", { level: 2, name: "Then" });
  let scrolled = false;
  heading.scrollIntoView = () => {
    scrolled = true;
  };
  fireEvent.click(within(onPage).getByRole("button", { name: "Then" }));
  expect(scrolled).toBe(true);
});

test("an empty page says it is still being written", () => {
  routerState.search = "page=manual/second";
  render(<HelpApp help={HELP} />);
  expect(screen.getByText("This page is still being written.")).toBeTruthy();
});

test("off the index the bar's search takes the page with its results", () => {
  routerState.search = "page=manual/second";
  render(<HelpApp help={HELP} />);
  fireEvent.change(screen.getByRole("searchbox", { name: "Search the manual" }), { target: { value: "rule" } });
  expect(screen.getByRole("status").textContent).toBe("2 results for “rule”");
  expect(screen.queryByText("This page is still being written.")).toBeNull();
});
