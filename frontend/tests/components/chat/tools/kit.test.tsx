// The pieces every tool card is built from: the frame, bands, tabs, a grid, file tiles and cards, a failure, and the formatting beneath them.
import "@/components/os/apps";
import { expect, spyOn, test } from "bun:test";
import { fireEvent, render, renderHook, act, screen, waitFor } from "@testing-library/react";
import {
  Band,
  Chip,
  CopyButton,
  DataGrid,
  Empty,
  Facts,
  Failure,
  FileCards,
  FileTiles,
  Frame,
  Mono,
  Outcome,
  PairTable,
  Tabs,
  duration,
  httpReason,
  plural,
  recordsGrid,
  toCsv,
  useTab,
  words,
} from "@/components/chat/tools/kit";
import type { Attachment } from "@/lib/chat-stream";
import { router } from "../../../next";

test("a duration reads in ms, seconds, or minutes and seconds", () => {
  expect(duration(312)).toBe("312 ms");
  expect(duration(2300)).toBe("2.3 s");
  expect(duration(95000)).toBe("1 m 35 s");
});

test("a count takes its word in one or many", () => {
  expect(plural(1, "row")).toBe("1 row");
  expect(plural(1200, "memory", "memories")).toBe("1,200 memories");
});

test("an HTTP code has its reason, an unknown one none", () => {
  expect(httpReason(404)).toBe("Not Found");
  expect(httpReason(299)).toBe("");
});

test("a code reads as words, and nothing reads as Failed", () => {
  expect(words("malformed_call")).toBe("Malformed call");
  expect(words("::")).toBe("Failed");
});

test("rows go to CSV with fields quoted where they need it", () => {
  expect(toCsv(["a", "b"], [["x,y", null], [{ n: 1 }, 'say "hi"']])).toBe('a,b\n"x,y",\n"{""n"":1}","say ""hi"""');
});

test("records become columns in the order first seen, and rows under them", () => {
  expect(recordsGrid([{ a: 1 }, { b: 2, a: 3 }])).toEqual({ columns: ["a", "b"], rows: [[1, undefined], [3, 2]] });
});

test("a frame shows its head and aside, a spinner while running, and a failed edge", () => {
  const running = render(<Frame phase="running" head={<span>GET /user</span>} aside={<span>3 ms</span>} />);
  expect(screen.getByText("GET /user")).toBeTruthy();
  expect(screen.getByText("3 ms")).toBeTruthy();
  expect(document.querySelector("section")?.getAttribute("aria-busy")).toBe("true");
  running.unmount();
  render(<Frame phase="failed" head="x">body</Frame>);
  expect(document.querySelector("section")?.className).toContain("border-danger/35");
});

test("a band shows its title, aside and body; the small atoms show their words", () => {
  render(
    <>
      <Band title="Response" aside={<span>200</span>}>
        <Empty>Nothing here</Empty>
      </Band>
      <Band flush>flush body</Band>
      <Facts>
        <span>4 KB</span>
      </Facts>
      <Chip tone="accent">a</Chip>
      <Chip tone="paused">p</Chip>
      <Chip tone="success">s</Chip>
      <Chip tone="danger">d</Chip>
      <Mono tone="dim">dim</Mono>
      <Mono tone="warn">warn</Mono>
      <Mono tone="error">error</Mono>
      <Mono>plain</Mono>
    </>,
  );
  expect(screen.getByText("Response")).toBeTruthy();
  expect(screen.getByText("Nothing here")).toBeTruthy();
  expect(screen.getByText("flush body")).toBeTruthy();
  expect(screen.getByText("d").className).toContain("text-danger");
  expect(screen.getByText("warn").className).toContain("text-warning");
});

test("an outcome says its label in each phase", () => {
  render(
    <>
      <Outcome phase="running" label="Running" />
      <Outcome phase="failed" label="404" />
      <Outcome phase="ok" label="Saved" />
      <Outcome phase="ok" label="Staged" tone="warn" />
    </>,
  );
  expect(screen.getByText("404")).toBeTruthy();
  expect(screen.getByText("Staged")).toBeTruthy();
});

test("no tabs draw nothing, one tab is only its name, several are chosen between", () => {
  const none = render(<Tabs tabs={[]} value="" onChange={() => {}} />);
  expect(none.container.innerHTML).toBe("");
  none.unmount();
  const one = render(<Tabs tabs={[{ value: "a", label: "Body", count: 2 }]} value="a" onChange={() => {}} />);
  expect(screen.queryByRole("tab")).toBeNull();
  expect(screen.getByText("Body")).toBeTruthy();
  one.unmount();
  const picked: string[] = [];
  render(<Tabs tabs={[{ value: "a", label: "Body" }, { value: "b", label: "Headers", count: 3 }]} value="a" onChange={(v) => picked.push(v)} />);
  fireEvent.click(screen.getByRole("tab", { name: /Headers/ }));
  expect(picked).toEqual(["b"]);
});

test("the chosen tab starts at the first and falls back when it vanishes", () => {
  const { result, rerender } = renderHook(({ tabs }) => useTab(tabs), {
    initialProps: { tabs: [{ value: "a", label: "A" }, { value: "b", label: "B" }] },
  });
  expect(result.current[0]).toBe("a");
  act(() => result.current[1]("b"));
  expect(result.current[0]).toBe("b");
  rerender({ tabs: [{ value: "a", label: "A" }] });
  expect(result.current[0]).toBe("a");
});

test("a refused copy does not throw", async () => {
  const writes = spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("no"));
  render(<CopyButton text="x" what="it" />);
  fireEvent.click(screen.getByRole("button", { name: "Copy it" }));
  await waitFor(() => expect(writes).toHaveBeenCalled());
  writes.mockRestore();
});

test("pairs show where each goes when any says", () => {
  render(<PairTable pairs={[{ key: "owner", value: "ada", where: "path" }, { key: "page", value: 2 }]} />);
  expect(screen.getByText("path")).toBeTruthy();
  expect(screen.getByText("2")).toBeTruthy();
});

test("a grid numbers its rows, right-aligns numbers and names the rows it left out", () => {
  render(<DataGrid columns={["name", "age"]} rows={[["ada", 36], ["a very long name that goes past forty characters", null], ["bob", 7]]} cap={2} />);
  expect(screen.getByText("ada")).toBeTruthy();
  expect(screen.getByText("age").className).toContain("text-right");
  expect(screen.getByText("Showing 2 of 3 rows.")).toBeTruthy();
  expect(screen.queryByText("bob")).toBeNull();
});

const FILES: Attachment[] = [
  { staged_file: "/files/chart.png", content_type: "image/png", bytes: 2048, name: "chart.png" },
  { staged_file: "/files/a.mp4", content_type: "video/mp4", bytes: 1, name: "a.mp4" },
  { staged_file: "/files/a.mp3", content_type: "audio/mpeg", bytes: 1, name: "a.mp3" },
  { staged_file: "/files/a.csv", content_type: "text/csv", bytes: 1, name: "a.csv" },
  { staged_file: "/files/a.json", content_type: "application/json", bytes: 1, name: "a.json" },
  { staged_file: "/files/a.pdf", content_type: "application/pdf", bytes: 1, name: "a.pdf" },
  { staged_file: "/files/a.bin", content_type: "application/octet-stream", bytes: 1, name: "a.bin" },
];

test("file tiles show each name and size, and open the one clicked", () => {
  const opened: string[] = [];
  render(<FileTiles files={FILES} onOpenFile={(f) => opened.push(f.name)} />);
  expect(screen.getByText("2.0 KB")).toBeTruthy();
  fireEvent.click(screen.getByText("chart.png"));
  expect(opened).toEqual(["chart.png"]);
});

test("file tiles with nowhere to open are not pressable", () => {
  render(<FileTiles files={FILES.slice(0, 1)} />);
  expect((screen.getByRole("button") as HTMLButtonElement).disabled).toBe(true);
});

test("a file card opens its app, and a file no app opens goes to the chat's viewer", () => {
  const opened: string[] = [];
  render(<FileCards files={[FILES[0]!, FILES[6]!]} onOpenFile={(f) => opened.push(f.name)} />);
  expect(screen.getByRole("list", { name: "Files made" })).toBeTruthy();
  fireEvent.click(screen.getByTitle("Open chart.png"));
  expect(router.pushed[0]).toContain("/gallery");
  fireEvent.click(screen.getByTitle("Open a.bin"));
  expect(opened).toEqual(["a.bin"]);
});

test("a failure shows its message and how to fix it", () => {
  const told = render(<Failure error={{ code: "HTTP 401", message: "bad token", hint: "Connect it again" }} fix={<button>Connect</button>} />);
  expect(screen.getByText("bad token")).toBeTruthy();
  expect(screen.getByText("Connect it again")).toBeTruthy();
  told.unmount();
  const fixOnly = render(<Failure error={{ code: "x" }} fix={<button>Retry</button>} />);
  expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
  fixOnly.unmount();
  render(<Failure error={{ code: "x" }}>own words</Failure>);
  expect(screen.getByText("own words")).toBeTruthy();
});
