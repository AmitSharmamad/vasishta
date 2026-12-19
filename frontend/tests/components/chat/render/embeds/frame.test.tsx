// What every embed shares: a link read as a web address, the plain-link fallback, and the host that claims its player.
import { afterEach, expect, test } from "bun:test";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Frame, Unplayable, host, webUrl } from "@/components/chat/render/embeds/frame";
import { closeFrame, useFrames } from "@/lib/floating";

const SRC = "https://player.vimeo.com/video/1";

afterEach(() => {
  act(() => closeFrame(SRC));
});

test("a link's host loses www and its case", () => {
  expect(host(new URL("https://WWW.YouTube.com/watch"))).toBe("youtube.com");
});

test("a bare host becomes https; anything not on the web is refused", () => {
  expect(webUrl("vimeo.com/1")?.href).toBe("https://vimeo.com/1");
  expect(webUrl(" http://a.org ")?.protocol).toBe("http:");
  expect(webUrl("ftp://a.org")).toBeNull();
  expect(webUrl("http://")).toBeNull();
});

test("an unplayable web link stays a link; anything else stays text", () => {
  const web = render(<Unplayable url="https://a.org/x" label="Can't play" />);
  expect(screen.getByRole("link", { name: "https://a.org/x" }).getAttribute("target")).toBe("_blank");
  web.unmount();
  render(<Unplayable url="not a link" label="Can't play" />);
  expect(screen.getByText("not a link").tagName).toBe("SPAN");
});

test("a host claims its frame, pops it out, brings it back, and lets it go", async () => {
  let keys: string[] = [];
  function Probe() {
    keys = [...useFrames().keys()];
    return null;
  }
  const { unmount } = render(
    <>
      <div style={{ overflowY: "auto" }}>
        <Frame src={SRC} title="Film" allow="autoplay" caption="A film" />
      </div>
      <Probe />
    </>,
  );
  expect(keys).toEqual([SRC]);
  expect(screen.getByText("A film")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Pop the player out" }));
  expect(screen.getByText("Playing in the floating player")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Bring it back" }));
  expect(screen.getByRole("button", { name: "Pop the player out" })).toBeTruthy();
  await act(async () => {
    window.dispatchEvent(new Event("resize"));
    await new Promise((done) => setTimeout(done, 30));
  });
  unmount();
  render(<Probe />);
  expect(keys).toEqual([]);
});

test("a fixed-height card keeps its height", () => {
  render(<Frame src={SRC} title="Track" allow="" height={152} />);
  expect((document.querySelector("figure > div") as HTMLElement).style.height).toBe("152px");
});
