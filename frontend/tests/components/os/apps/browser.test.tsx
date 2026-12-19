// Browser keeps pages in tabs: in the desktop app each is a webview it drives, in a plain browser an address opens a tab of that browser.
import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { BrowserApp } from "@/components/os/apps/browser";
import { answer } from "../../../fetch";

/** What a stand-in webview was asked to do, and the page it says it is on. */
type Webview = HTMLElement & { src: string; said: string[]; page: string; history: { back: boolean; forward: boolean } };

let opened: string[];
let restores: (() => void)[];

beforeEach(() => {
  opened = [];
  const open = spyOn(window, "open").mockImplementation((url) => {
    opened.push(String(url));
    return null;
  });
  restores = [() => open.mockRestore()];
});

afterEach(() => {
  for (const restore of restores) restore();
});

/** Makes this page the desktop app's: <webview> is known, and each one made is a stand-in that records what it is asked. */
function insideTheDesktopApp(): Webview[] {
  const made: Webview[] = [];
  const known = customElements.get.bind(customElements);
  const get = spyOn(customElements, "get").mockImplementation((name) => (name === "webview" ? HTMLElement : known(name)));
  const create = document.createElement.bind(document);
  const element = spyOn(document, "createElement").mockImplementation((tag: string, options?: ElementCreationOptions) => {
    if (tag !== "webview") return create(tag, options);
    const view = Object.assign(create("div"), {
      src: "",
      said: [] as string[],
      page: "",
      history: { back: false, forward: false },
    }) as Webview;
    Object.assign(view, {
      getURL: () => view.page,
      canGoBack: () => view.history.back,
      canGoForward: () => view.history.forward,
      goBack: () => void view.said.push("back"),
      goForward: () => void view.said.push("forward"),
      reload: () => void view.said.push("reload"),
      stop: () => void view.said.push("stop"),
    });
    made.push(view);
    return view;
  });
  restores.push(() => get.mockRestore(), () => element.mockRestore());
  return made;
}

function typeAddress(text: string) {
  const address = screen.getByLabelText("Address");
  fireEvent.change(address, { target: { value: text } });
  fireEvent.submit(address.closest("form")!);
}

function tabTitles(): string[] {
  return screen.getAllByRole("button", { name: /^Close / }).map((button) => (button.getAttribute("aria-label") ?? "").slice("Close ".length));
}

test("in a plain browser an address opens a tab of that browser", () => {
  render(<BrowserApp file={null} />);
  expect(screen.getByText("Pages open in a tab of your browser")).toBeTruthy();
  typeAddress("example.com");
  typeAddress("https://vasishta.test/page");
  typeAddress("localhost:3000");
  typeAddress("weather in pune");
  typeAddress("   ");
  expect(opened).toEqual(["https://example.com", "https://vasishta.test/page", "https://localhost:3000", "https://duckduckgo.com/?q=weather%20in%20pune"]);
});

test("new tabs open beside the rest, close by button or middle click, and the last closed leaves a new one", () => {
  render(<BrowserApp file={null} />);
  fireEvent.click(screen.getByLabelText("New tab"));
  expect(tabTitles()).toEqual(["New tab", "New tab"]);
  fireEvent(screen.getAllByRole("button", { name: "Close New tab" })[0]!.parentElement!, new MouseEvent("auxclick", { bubbles: true, button: 1 }));
  expect(tabTitles()).toEqual(["New tab"]);
  fireEvent.click(screen.getByRole("button", { name: "Close New tab" }));
  expect(tabTitles()).toEqual(["New tab"]);
});

test("a page the agent wrote opens in its own tab, framed, and another opens beside it", async () => {
  answer("/api/agent/files/a.html", new Response("<p>A</p>"));
  answer("/api/agent/files/b.html", new Response("<p>B</p>"));
  const { rerender } = render(<BrowserApp file={{ path: "/sandbox/a.html", name: "a.html" }} />);
  expect((await screen.findByTitle("a.html")).getAttribute("srcdoc")).toBe("<p>A</p>");
  expect((screen.getByRole("button", { name: "Open in your browser" }) as HTMLButtonElement).disabled).toBe(true);
  rerender(<BrowserApp file={{ path: "/sandbox/b.html", name: "b.html" }} />);
  await screen.findByTitle("b.html");
  expect(tabTitles()).toEqual(["a.html", "b.html"]);
  fireEvent.click(screen.getByRole("button", { name: "Close b.html" }));
  expect(tabTitles()).toEqual(["a.html"]);
});

test("in the desktop app an address loads in the tab's webview, which the bar then drives", () => {
  const views = insideTheDesktopApp();
  render(<BrowserApp file={null} />);
  expect(screen.getByText("Type an address")).toBeTruthy();
  typeAddress("example.com");
  expect(opened).toEqual([]);
  const view = views[0]!;
  expect(view.src).toBe("https://example.com");
  expect(tabTitles()).toEqual(["example.com"]);

  act(() => {
    view.dispatchEvent(new Event("did-start-loading"));
  });
  fireEvent.click(screen.getByRole("button", { name: "Stop" }));
  view.page = "https://example.com/next";
  view.history = { back: true, forward: true };
  act(() => {
    view.dispatchEvent(new Event("did-stop-loading"));
    view.dispatchEvent(Object.assign(new Event("page-title-updated"), { title: "Example" }));
  });
  expect(tabTitles()).toEqual(["Example"]);
  expect((screen.getByLabelText("Address") as HTMLInputElement).value).toBe("https://example.com/next");
  fireEvent.click(screen.getByRole("button", { name: "Back" }));
  fireEvent.click(screen.getByRole("button", { name: "Forward" }));
  fireEvent.click(screen.getByRole("button", { name: "Reload" }));
  fireEvent.click(screen.getByRole("button", { name: "Open in your browser" }));
  expect(view.said).toEqual(["stop", "back", "forward", "reload"]);
  expect(opened).toEqual(["https://example.com/next"]);
});

test("a second address in the same tab moves its webview, and closing the tab removes it", () => {
  const views = insideTheDesktopApp();
  render(<BrowserApp file={null} />);
  typeAddress("one.test");
  typeAddress("two.test");
  expect(views.length).toBe(1);
  expect(views[0]!.src).toBe("https://two.test");
  fireEvent.click(screen.getByRole("button", { name: "Close two.test" }));
  expect(views[0]!.isConnected).toBe(false);
});

test("while the pointer is held the pages let it pass over them", () => {
  insideTheDesktopApp();
  const { container } = render(<BrowserApp file={null} />);
  typeAddress("example.com");
  fireEvent.pointerDown(document.body);
  expect(container.querySelector("div.pointer-events-none")).toBeTruthy();
  fireEvent.pointerUp(document.body);
  expect(container.querySelector("div.pointer-events-none")).toBeNull();
});
