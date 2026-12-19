// The corpus search as its own page shows it, and the documents a GetDocs read, one tab each.
import { expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { DocReader, QueryField, SearchResults } from "@/components/chat/tools/search";

test("the query field shows the words, the scope and how many were asked for", () => {
  render(<QueryField query="list repos" tags={["github"]} k={5} />);
  expect(screen.getByText("list repos")).toBeTruthy();
  expect(screen.getByText("github")).toBeTruthy();
  expect(screen.getByText("top 5")).toBeTruthy();
});

test("search results show the notes, each hit and the facets", () => {
  render(
    <SearchResults
      call={{
        args: { query: "repos", tag: "github", k: 3 },
        result: {
          notes: [{ kind: "corrected", text: "repositories" }],
          hits: [
            { id: "github/repos/list", title: "List repos", snippet: "Lists the repos of a user" },
            { id: "github/repos/get", title: "Get a repo", snippet: "", low: true },
          ],
          facets: ["github"],
        },
        ms: 12,
      }}
      opened={["github/repos/list"]}
    />,
  );
  expect(screen.getByText("Showing results for")).toBeTruthy();
  expect(screen.getByRole("link", { name: "List repos" })).toBeTruthy();
  expect(screen.getByText("Low confidence")).toBeTruthy();
  expect(screen.getByText("Read")).toBeTruthy();
  expect(screen.getByText("Narrow by")).toBeTruthy();
  expect(screen.getByText("12 ms")).toBeTruthy();
});

test("a search with no hits suggests a broader phrasing", () => {
  render(<SearchResults call={{ args: { query: "zzz", tag: ["a", "b"] }, result: { notes: [], hits: [], facets: [] } }} />);
  expect(screen.getByText(/No document matched/)).toBeTruthy();
});

test("a failed search shows the refusal", () => {
  render(<SearchResults call={{ args: { query: "x" }, error: { code: "no_provider" } }} />);
  expect(screen.getByText("No provider")).toBeTruthy();
});

test("a running search shows only its field", () => {
  render(<SearchResults call={{ args: { query: "x" }, running: true }} />);
  expect(screen.queryByRole("list")).toBeNull();
});

test("several documents read as tabs, with the ones not found named", () => {
  render(
    <DocReader
      call={{
        args: { ids: ["a", "b", "c"] },
        result: { docs: [{ id: "a", markdown: "Doc A text" }, { id: "b", markdown: "Doc B text" }], missing: ["c"] },
        ms: 3,
      }}
    />,
  );
  expect(screen.getByText("3 documents")).toBeTruthy();
  expect(screen.getByText("1 not found")).toBeTruthy();
  expect(screen.getByText("Doc A text")).toBeTruthy();
  fireEvent.click(screen.getByRole("tab", { name: "b" }));
  expect(screen.getByText("Doc B text")).toBeTruthy();
  expect(screen.getByText("No document under")).toBeTruthy();
});

test("one document is named by its id; a failed read shows why", () => {
  const one = render(<DocReader call={{ args: { ids: ["a"] }, result: { docs: [{ id: "a", markdown: "Only" }], missing: [] } }} />);
  expect(screen.getAllByText("a").length).toBeGreaterThan(0);
  expect(screen.queryByRole("tab")).toBeNull();
  one.unmount();
  const failed = render(<DocReader call={{ args: { ids: ["a"] }, error: { code: "timeout" } }} />);
  expect(screen.getByText("Timeout")).toBeTruthy();
  failed.unmount();
  render(<DocReader call={{ args: { ids: ["a"] }, running: true }} />);
  expect(screen.queryByText("Only")).toBeNull();
});
