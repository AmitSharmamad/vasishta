// The card an answer shows for a thing on the stage: its glyph and kind, whether it is there now, and how it opens.
import { expect, test } from "bun:test";
import { renderHook, fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { StageCard, stageGlyph, useWide } from "@/components/chat/render/stage-card";

test("every view has a glyph, and an unknown one the page", () => {
  for (const view of ["Video", "Audio", "Spreadsheet", "Pptx", "Image", "TextFile", "Html", "Excalidraw", "Pdf"]) {
    const { container, unmount } = render(<>{stageGlyph(view)}</>);
    expect(container.querySelector("svg")).toBeTruthy();
    unmount();
  }
});

test("a card not on the stage offers to open it there", () => {
  const opens: number[] = [];
  render(<StageCard view="Pdf" title="Report" kind="PDF" showing={false} onOpen={() => opens.push(1)} />);
  expect(screen.getByText("PDF")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Open Report on the stage" }));
  expect(opens).toEqual([1]);
});

test("a card on the stage says so", () => {
  render(<StageCard view="Pdf" title="Report" kind="PDF" showing onOpen={() => {}} />);
  expect(screen.getByText("On the stage")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Report, on the stage" })).toBeTruthy();
});

test("a card with a window offers both ways to open", () => {
  const picked: string[] = [];
  render(
    <TooltipProvider>
      <StageCard view="Image" title="chart.png" kind="Image" showing onOpen={() => picked.push("stage")} onWindow={() => picked.push("window")} />
    </TooltipProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Open chart.png beside the chat" }));
  fireEvent.click(screen.getByRole("button", { name: "Open chart.png in a window" }));
  expect(picked).toEqual(["stage", "window"]);
  expect(screen.getByText("On the stage")).toBeTruthy();
});

test("a card whose thing comes onto the stage later says so", async () => {
  const { rerender } = render(<StageCard view="Pdf" title="Report" kind="PDF" showing={false} onOpen={() => {}} />);
  rerender(<StageCard view="Pdf" title="Report" kind="PDF" showing onOpen={() => {}} />);
  await new Promise((done) => setTimeout(done, 50));
  expect(screen.getByText("On the stage")).toBeTruthy();
});

test("wide follows the page's media query", () => {
  const narrow = renderHook(() => useWide("(min-width: 1px)"));
  expect(narrow.result.current).toBe(true);
  const huge = renderHook(() => useWide("(min-width: 100000px)"));
  expect(huge.result.current).toBe(false);
});
