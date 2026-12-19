// An HTML file shows live in a sandboxed frame, or says it could not load.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { HtmlView } from "@/components/os/apps/gallery/html-view";
import { answer } from "../../../../fetch";

test("the page's text becomes the frame's document, sandboxed", async () => {
  answer("GET /api/agent/files/page.html", new Response("<h1>Hi</h1>"));
  render(<HtmlView url="/api/agent/files/page.html" title="page.html" />);
  const frame = await screen.findByTitle("page.html");
  expect(frame.getAttribute("srcdoc")).toBe("<h1>Hi</h1>");
  expect(frame.getAttribute("sandbox")).toBe("allow-scripts allow-forms allow-popups allow-modals");
});

test("a page that does not load says to download it", async () => {
  render(<HtmlView url="/api/agent/files/gone.html" title="gone.html" />);
  await screen.findByText("Could not load this page — download it instead.");
});
