// A chat's file components: a card or the file itself in an answer, opened on the stage or in a window, and the viewer in the panel.
import "@/components/os/apps";
import { afterEach, expect, test } from "bun:test";
import { useEffect, type ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AudioFile, FILES, HtmlFile, ImageFile, PdfFile } from "@/components/chat/render/files";
import { registry } from "@/components/chat/render/registry";
import { RenderLive, RenderPlace, RenderSession, RenderWindow, type OpenWindow } from "@/components/chat/render/session";
import { showFile, useViewer, type Viewer } from "@/lib/viewer";
import { answer } from "../../../fetch";

afterEach(() => {
  showFile("", null);
});

let seen: Viewer | null = null;

function ViewerProbe() {
  const viewer = useViewer();
  useEffect(() => {
    seen = viewer;
  });
  return null;
}

function inChat(node: ReactNode, options: { session?: string; live?: boolean; place?: "answer" | "panel"; openWindow?: OpenWindow } = {}) {
  return render(
    <TooltipProvider>
      <RenderWindow.Provider value={options.openWindow ?? null}>
        <RenderSession.Provider value={options.session ?? "chat-files"}>
          <RenderLive.Provider value={options.live ?? false}>
            <RenderPlace.Provider value={options.place ?? "answer"}>
              {node}
              <ViewerProbe />
            </RenderPlace.Provider>
          </RenderLive.Provider>
        </RenderSession.Provider>
      </RenderWindow.Provider>
    </TooltipProvider>,
  );
}

test("outside a chat a file shows its path as text", () => {
  render(<PdfFile path="/files/report.pdf" />);
  expect(screen.getByText("/files/report.pdf").tagName).toBe("CODE");
});

test("a card in an answer opens its file on the stage, then says it is there", () => {
  inChat(<PdfFile path="/files/report.pdf" name="Report" />);
  expect(screen.getByText("PDF")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Open Report on the stage" }));
  expect(seen?.file?.staged_file).toBe("/files/report.pdf");
  expect(seen?.view).toBe("Pdf");
  expect(screen.getByRole("button", { name: "Report, on the stage" })).toBeTruthy();
});

test("a card drawn while its turn runs opens its file by itself, once", () => {
  inChat(<PdfFile path="/files/live.pdf" />, { session: "chat-live-files", live: true });
  expect(seen?.file?.staged_file).toBe("/files/live.pdf");
  showFile("", null);
  inChat(<PdfFile path="/files/live.pdf" />, { session: "chat-live-files", live: true });
  expect(seen).toBeNull();
});

test("on the desktop a card offers its app's window beside the stage", () => {
  const windows: Parameters<OpenWindow>[0][] = [];
  inChat(<PdfFile path="/files/report.pdf" />, { openWindow: (opened) => windows.push(opened) });
  fireEvent.click(screen.getByRole("button", { name: "Open report.pdf in a window" }));
  expect(windows[0]?.element).toEqual({ type: "Pdf", props: { path: "/files/report.pdf", name: undefined, at: undefined, playing: undefined } });
  fireEvent.click(screen.getByRole("button", { name: "Open report.pdf beside the chat" }));
  expect(seen?.file?.staged_file).toBe("/files/report.pdf");
});

test("an image is drawn in the answer itself and opens beside the chat", () => {
  inChat(<ImageFile path="/files/chart.png" />);
  expect(screen.getByRole("img", { name: "chart.png" }).getAttribute("src")).toBe("/api/agent/files/chart.png");
  fireEvent.click(screen.getByRole("button", { name: "Open beside the chat: chart.png" }));
  expect(seen?.view).toBe("Image");
});

test("on the desktop an image opens in its app", () => {
  const windows: Parameters<OpenWindow>[0][] = [];
  inChat(<ImageFile path="/files/chart.png" />, { openWindow: (opened) => windows.push(opened) });
  fireEvent.click(screen.getByRole("button", { name: /^Open in .*: chart\.png$/ }));
  expect(windows[0]?.label).toBe("chart.png");
});

test("a player asked to play opens as an element from its moment", () => {
  inChat(<AudioFile path="/files/song.mp3" at={12} />);
  fireEvent.click(screen.getByRole("button", { name: "Open song.mp3 on the stage" }));
  expect(seen?.element).toEqual({ type: "Audio", props: { path: "/files/song.mp3", name: undefined, at: 12, playing: undefined } });
});

test("in the panel a file draws its viewer", async () => {
  answer("GET /api/agent/files/site.html", new Response("<h1>Site</h1>"));
  inChat(<HtmlFile path="/files/site.html" name="Site" />, { place: "panel" });
  expect(await screen.findByTitle("Site")).toBeTruthy();
});

test("every catalog component is in the registry and in the files map", () => {
  expect(Object.keys(registry).sort()).toEqual(Object.keys(FILES).sort());
  render(<>{registry.Docx({ path: "/files/a.docx" })}</>);
  expect(screen.getByText("/files/a.docx")).toBeTruthy();
});
