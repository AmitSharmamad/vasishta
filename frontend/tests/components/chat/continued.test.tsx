// A chat that continued another: the opening card names where it came from and what it carried; the old chat's last line names where it went.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { ContinuedLine, OpeningCard } from "@/components/chat/continued";

test("the opening card links the old chat, reads the brief and lists each carried result", () => {
  render(
    <OpeningCard
      entry={{
        kind: "opening",
        chat: "chat-41",
        brief: "Finish the **report** on churn.",
        pointers: [{ pointer: "result#0123456789ab", tool: "rest", reason: "The customers list" }],
      }}
    />,
  );
  expect(screen.getByRole("link", { name: "chat-41" }).getAttribute("href")).toBe("/chat/chat-41");
  expect(screen.getByText("report")).toBeTruthy();
  expect(screen.getByRole("list", { name: "Carried results" })).toBeTruthy();
  expect(screen.getByText("The customers list")).toBeTruthy();
});

test("an opening that carried nothing has no list", () => {
  render(<OpeningCard entry={{ kind: "opening", chat: "c1", brief: "Go on.", pointers: [] }} />);
  expect(screen.queryByRole("list")).toBeNull();
});

test("the continued line links the chat the work went to", () => {
  render(<ContinuedLine chat="chat 2" />);
  expect(screen.getByText(/Continued in/)).toBeTruthy();
  expect(screen.getByRole("link", { name: "chat 2" }).getAttribute("href")).toBe("/chat/chat%202");
});
