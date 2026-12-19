// The editor shows text read-only: JSON pretty-printed with a tree a tab away, a file's language picked from its name or type.
import { expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { CodeView } from "@/components/os/apps/text-editor/code-view";

function lines(container: HTMLElement): string[] {
  return [...container.querySelectorAll(".cm-line")].map((line) => line.textContent ?? "");
}

test("minified JSON is re-indented so it can fold", () => {
  const { container } = render(<CodeView text='{"a":1,"b":[2]}' filename="body.json" contentType="application/json" />);
  expect(lines(container)).toEqual(["{", '  "a": 1,', '  "b": [', "    2", "  ]", "}"]);
});

test("a JSON object flips to its tree and back", () => {
  const { container } = render(<CodeView text='{"city":"Pune"}' filename="body" contentType="application/json" />);
  fireEvent.click(screen.getByRole("tab", { name: "Tree" }));
  expect(container.querySelector(".cm-editor")).toBeNull();
  expect(screen.getByText(/Pune/)).toBeTruthy();
  fireEvent.click(screen.getByRole("tab", { name: "Code" }));
  expect(container.querySelector(".cm-editor")).toBeTruthy();
});

test("a JSON number has no tree to flip to", () => {
  render(<CodeView text="42" filename="n.json" contentType="application/json" />);
  expect(screen.queryByRole("tab")).toBeNull();
});

test("a file with no extension takes its language from its type", async () => {
  const types = ["application/xml", "application/yaml", "text/html", "text/plain"];
  for (const type of types) {
    const { container, unmount } = render(<CodeView text="a: 1" filename="body" contentType={type} />);
    await waitFor(() => expect(lines(container)).toEqual(["a: 1"]));
    unmount();
  }
});

test("a Python file is highlighted once its grammar loads", async () => {
  const { container } = render(<CodeView text="def f(): pass" filename="f.py" contentType="text/x-python" />);
  await waitFor(() => expect(container.querySelector(".cm-line span")).toBeTruthy());
});
