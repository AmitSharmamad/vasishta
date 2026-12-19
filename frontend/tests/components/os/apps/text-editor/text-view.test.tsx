// A text file reads formatted when it is markdown, with its source a tab away; any other text opens in the editor.
import { expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { TextView } from "@/components/os/apps/text-editor/text-view";
import { answer } from "../../../../fetch";

function file(name: string, contentType: string) {
  return { staged_file: name, name, content_type: contentType, bytes: 0 };
}

test("markdown reads formatted, and Source shows it in the editor", async () => {
  answer("/api/agent/files/notes.md", new Response("# Groceries\n\n- rice\n"));
  render(<TextView url="/api/agent/files/notes.md" file={file("notes.md", "text/markdown")} />);
  expect(screen.getByText("Loading text…")).toBeTruthy();
  expect((await screen.findByRole("heading", { name: "Groceries" })).tagName).toBe("H1");
  fireEvent.click(screen.getByRole("tab", { name: "Source" }));
  await screen.findByText("# Groceries");
  expect(screen.queryByRole("heading", { name: "Groceries" })).toBeNull();
});

test("a file named without .md is markdown by its type", async () => {
  answer("/api/agent/files/memory", new Response("## Kept"));
  render(<TextView url="/api/agent/files/memory" file={file("memory", "text/markdown")} />);
  expect((await screen.findByRole("heading", { name: "Kept" })).tagName).toBe("H2");
});

test("other text opens in the editor", async () => {
  answer("/api/agent/files/run.py", new Response("print('hello')\n"));
  const { container } = render(<TextView url="/api/agent/files/run.py" file={file("run.py", "text/x-python")} />);
  await screen.findByText("Loading text…");
  await screen.findByText(/print/);
  expect(container.querySelector(".cm-editor")).toBeTruthy();
  expect(screen.queryByRole("tab")).toBeNull();
});

test("text past the cap shows its first part and says how much there is", async () => {
  answer("/api/agent/files/big.log", new Response("x".repeat(2_100_000)));
  render(<TextView url="/api/agent/files/big.log" file={file("big.log", "text/plain")} />);
  await screen.findByText("Showing the first 2 MB of 2.0 MB.");
});

test("a file that does not load says to download it", async () => {
  render(<TextView url="/api/agent/files/gone.txt" file={file("gone.txt", "text/plain")} />);
  await screen.findByText("Could not load this file — download it instead.");
});
