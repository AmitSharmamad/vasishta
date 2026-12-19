// A new chat greets by the part of the day and places the composer; the stage preview rolls through examples to try.
import { afterEach, expect, setSystemTime, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { HINTS, IDEAS, NewChatStart, StagePreview, type Idea } from "@/components/chat/new-chat";

afterEach(() => {
  setSystemTime();
});

test("the box rolls through its own name, then every idea", () => {
  expect(HINTS[0]).toBe("Message Vasishta");
  expect(HINTS.length).toBe(IDEAS.length + 1);
});

test("the greeting names the part of the day and the composer sits under it", () => {
  setSystemTime(new Date(2026, 11, 19, 9, 0));
  render(<NewChatStart prompt={null} composer={<p>the composer</p>} />);
  expect(screen.getByRole("heading", { name: "Good morning. What should we do?" })).toBeTruthy();
  expect(screen.getByText("the composer")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "About Me" })).toBeNull();
});

test("late at night the greeting says evening, and the afternoon says afternoon", () => {
  setSystemTime(new Date(2026, 11, 19, 2, 0));
  const night = render(<NewChatStart prompt={null} composer={null} />);
  expect(screen.getByRole("heading", { name: "Good evening. What should we do?" })).toBeTruthy();
  night.unmount();
  setSystemTime(new Date(2026, 11, 19, 15, 0));
  render(<NewChatStart prompt={null} composer={null} />);
  expect(screen.getByRole("heading", { name: "Good afternoon. What should we do?" })).toBeTruthy();
});

test("a standing prompt opens from About Me", () => {
  render(<NewChatStart prompt="Be brief." composer={null} />);
  fireEvent.click(screen.getByRole("button", { name: "About Me" }));
  expect(screen.getByRole("dialog")).toBeTruthy();
});

test("the stage preview offers its example to try, and moves to the next on a click", () => {
  const picked: Idea[] = [];
  render(<StagePreview onPick={(idea) => picked.push(idea)} onClose={() => {}} />);
  expect(screen.getByText("Chart revenue by month from a CSV")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "A listener" }));
  expect(screen.getByRole("button", { name: "A listener" }).getAttribute("aria-current")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "Try this" }));
  expect(picked.map((idea) => idea.id)).toEqual(["listen"]);
  expect(screen.getByText("Pull requests on acme/web")).toBeTruthy();
});

test("the reel moves on when its bar fills, and a card behind comes forward on a click", () => {
  const { container } = render(<StagePreview onPick={() => {}} onClose={() => {}} />);
  fireEvent.animationEnd(container.querySelector(".reel-fill")!);
  expect(screen.getByRole("button", { name: "A listener" }).getAttribute("aria-current")).toBe("true");
  fireEvent.click(container.querySelector("[data-deck-behind]")!);
  expect(screen.getByRole("button", { name: "A chart" }).getAttribute("aria-current")).toBe("true");
});

test("the pointer tilts the deck and leaving rights it", () => {
  const { container } = render(<StagePreview onPick={() => {}} onClose={() => {}} />);
  const deck = container.querySelector<HTMLElement>("[aria-hidden].relative.w-full")!;
  fireEvent.pointerMove(deck, { clientX: 10, clientY: 10 });
  fireEvent.pointerLeave(deck);
  expect(deck.style.getPropertyValue("--ry")).toBe("-3deg");
});

test("resting on the stage pauses the reel, and the stage closes on its button", () => {
  const closed: string[] = [];
  const { container } = render(<StagePreview onPick={() => {}} onClose={() => closed.push("closed")} />);
  const reel = container.querySelector<HTMLElement>(".flex-col.justify-center")!;
  fireEvent.mouseEnter(reel);
  expect(reel.getAttribute("data-paused")).toBe("true");
  fireEvent.mouseLeave(reel);
  expect(reel.getAttribute("data-paused")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Close the stage" }));
  expect(closed).toEqual(["closed"]);
});
