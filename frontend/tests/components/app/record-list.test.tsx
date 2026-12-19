// The list of records: column heads when named, each row a link with its facts, state, cells, action and right-click menu.
import { beforeEach, expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { RecordList, RecordRow } from "@/components/app/record-list";

beforeEach(() => {
  if (globalThis.ResizeObserver === undefined) {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

test("a list with a head names its columns once and its rows line up under them", () => {
  const { container } = render(
    <RecordList
      label="Timers"
      footer="2 timers"
      head={{ name: "Name", cells: [{ label: "Does", className: "w-16" }], action: "w-20" }}
    >
      <RecordRow
        href="/timers/1"
        icon={<svg />}
        title="Morning brief"
        meta="Every day at 08:00"
        state={<button type="button">Connect</button>}
        cells={[{ node: "Sends", className: "w-16" }]}
        actionClassName="w-20"
        action={<button type="button">Pause</button>}
        selected
      />
    </RecordList>,
  );
  const head = container.querySelector("[data-slot=record-head]") as HTMLElement;
  expect(head.textContent).toBe("NameDoes");
  expect(screen.getByRole("list", { name: "Timers" })).toBeTruthy();
  expect(screen.getByText("2 timers")).toBeTruthy();
  const link = screen.getByRole("link", { name: "Morning brief" });
  expect(link.getAttribute("href")).toBe("/timers/1");
  expect(link.getAttribute("aria-current")).toBe("true");
  expect(screen.getByText("Every day at 08:00")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Connect" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
  expect(container.querySelector("[data-slot=record-cell]")?.textContent).toBe("Sends");
  expect(container.querySelector("[data-slot=record-row]")?.getAttribute("data-state")).toBe("selected");
});

test("a list without a head or a footer is the rows alone", () => {
  const { container } = render(
    <RecordList>
      <RecordRow href="/memories/1" icon={<svg />} title="Amit likes tea" long muted />
    </RecordList>,
  );
  expect(container.querySelector("[data-slot=record-head]")).toBeNull();
  const link = screen.getByRole("link", { name: "Amit likes tea" });
  expect(link.className).toContain("line-clamp-2");
  expect(link.className).toContain("text-muted-foreground");
  expect(link.getAttribute("aria-current")).toBeNull();
});

test("a row with a menu opens it on a right click", () => {
  render(
    <RecordList>
      <RecordRow href="/services/1" icon={<svg />} title="Calendar" menu={[{ label: "Open", onSelect: () => {} }]} />
    </RecordList>,
  );
  const row = screen.getByText("Calendar");
  fireEvent.pointerDown(row, { button: 2 });
  fireEvent.contextMenu(row);
  expect(screen.getByRole("menuitem", { name: "Open" })).toBeTruthy();
});
