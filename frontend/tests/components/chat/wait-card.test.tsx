// The card every pause wears: its sentence and actions, long words folded behind Show all, and the settled line.
import { expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { Folded, Settled, WaitCard } from "@/components/chat/wait-card";

test("a live card shows who asks, the sentence, its body and its actions", () => {
  render(
    <WaitCard who="GitHub" sentence="needs a token" aside={<a href="/docs">Docs</a>} actions={<button>Connect</button>}>
      <p>Paste a token below.</p>
    </WaitCard>,
  );
  expect(screen.getByText("GitHub")).toBeTruthy();
  expect(screen.getByText("needs a token")).toBeTruthy();
  expect(screen.getByText("Paste a token below.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Connect" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Docs" })).toBeTruthy();
  expect(document.querySelector("section")?.className).toContain("gate-arrive");
});

test("an answered card loses its saffron ring and has no footer", () => {
  render(<WaitCard who="Slack" sentence="was connected" live={false} />);
  expect(document.querySelector("section")?.className).not.toContain("gate-arrive");
  expect(document.querySelector("footer")).toBeNull();
});

test("short words show whole, with no Show all", () => {
  render(<Folded text="A short reason." />);
  expect(screen.getByText("A short reason.")).toBeTruthy();
  expect(screen.queryByRole("button")).toBeNull();
});

test("long words fold to three lines until Show all is pressed", () => {
  const text = "word ".repeat(80);
  render(<Folded text={text} />);
  const paragraph = document.querySelector("p");
  expect(paragraph?.className).toContain("line-clamp-3");
  fireEvent.click(screen.getByRole("button", { name: "Show all" }));
  expect(paragraph?.className).not.toContain("line-clamp-3");
  expect(screen.getByRole("button", { name: "Show less" }).getAttribute("aria-expanded")).toBe("true");
});

test("a settled line says what was done, with its meta and action", () => {
  render(
    <Settled meta="2 min ago" action={<button>Undo</button>}>
      Connected GitHub
    </Settled>,
  );
  expect(screen.getByText("Connected GitHub")).toBeTruthy();
  expect(screen.getByText("2 min ago")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Undo" })).toBeTruthy();
});

test("a declined line and a working line each wear their own mark", () => {
  const declined = render(<Settled tone="declined">Not now</Settled>);
  expect(declined.container.querySelector("svg")).toBeTruthy();
  declined.unmount();
  render(<Settled tone="working">Resuming</Settled>);
  expect(document.querySelector(".working")).toBeTruthy();
});
