// The tool cards' shared pieces: highlighted code, a clamp with Show all, a foldable JSON tree, and the table a JSON value holds.
import { expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { Clamp, Highlighted, JsonTree, cellFace, parseJson, tableOf, type Json } from "@/components/chat/code";

test("code shows in its fence, even when it holds backticks itself", () => {
  const { container } = render(<Highlighted code={"echo ```hi```"} lang="bash" wrap={false} />);
  expect(container.textContent).toContain("echo ```hi```");
});

test("a short block is not clamped, a long one opens on Show all", () => {
  render(<Clamp long={false}>short</Clamp>);
  expect(screen.queryByRole("button")).toBeNull();
  render(<Clamp long>long text</Clamp>);
  fireEvent.click(screen.getByRole("button", { name: "Show all" }));
  expect(screen.getByRole("button", { name: "Show less" }).getAttribute("aria-expanded")).toBe("true");
});

test("text is read as JSON only when it is JSON", () => {
  expect(parseJson(' {"a":1} ')).toEqual({ a: 1 });
  expect(parseJson("42")).toBe(42);
  expect(parseJson("hello")).toBeUndefined();
  expect(parseJson("{broken")).toBeUndefined();
  expect(parseJson("")).toBeUndefined();
});

test("a JSON tree opens two levels and folds the rest, each leaf in its kind", () => {
  const value: Json = { name: "ada", age: 36, admin: true, boss: null, tags: [], deep: { inner: { x: 1 } } };
  render(<JsonTree value={value} />);
  expect(screen.getByText('"ada"')).toBeTruthy();
  expect(screen.getByText("36")).toBeTruthy();
  expect(screen.getByText("true")).toBeTruthy();
  expect(screen.getByText("null")).toBeTruthy();
  expect(screen.getByText("[]")).toBeTruthy();
  const inner = screen.getByRole("button", { name: /inner/ });
  expect(inner.getAttribute("aria-expanded")).toBe("false");
  expect(inner.textContent).toContain("{1}");
  fireEvent.click(inner);
  expect(screen.getByText("x")).toBeTruthy();
});

test("a long list is cut and the rest counted", () => {
  const many: Json = Array.from({ length: 52 }, (_, i) => i);
  render(<JsonTree value={many} />);
  expect(screen.getByText("… 2 more")).toBeTruthy();
});

test("the table is the value itself, or the first list of records inside it", () => {
  expect(tableOf([{ a: 1 }])).toEqual({ name: null, rows: [{ a: 1 }] });
  expect(tableOf({ total: 1, items: [{ a: 1 }] })).toEqual({ name: "items", rows: [{ a: 1 }] });
  expect(tableOf({ items: [1, 2] })).toBeNull();
  expect(tableOf("text")).toBeNull();
});

test("a cell reads a primitive as it is and anything nested as short JSON", () => {
  expect(cellFace(undefined)).toBeNull();
  expect(cellFace(7)).toBe("7");
  render(
    <p>
      {cellFace(null)}|{cellFace(false)}|{cellFace({ long: "x".repeat(80) })}
    </p>,
  );
  expect(screen.getByText("null")).toBeTruthy();
  expect(screen.getByText("false")).toBeTruthy();
  expect(screen.getByText(/…$/).textContent?.length).toBe(61);
});
