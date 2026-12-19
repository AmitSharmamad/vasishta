// What a new chat opens on: the model, the sample asks, and the standing prompt in its dialog.
import { expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { EmptyTranscript, StandingPromptDialog } from "@/components/chat/standing-prompt";

test("an empty chat names the model and lists things to try", () => {
  render(<EmptyTranscript model="deepseek-v4" prompt="You are Vasishta." />);
  expect(screen.getByText("deepseek-v4")).toBeTruthy();
  expect(screen.getByText("Things to try")).toBeTruthy();
  expect(screen.getByText("How do I refund a Stripe charge?")).toBeTruthy();
});

test("About Me opens the standing prompt", () => {
  render(<EmptyTranscript model="m" prompt="You are **Vasishta**." />);
  fireEvent.click(screen.getByRole("button", { name: "About Me" }));
  expect(screen.getByRole("dialog")).toBeTruthy();
  expect(screen.getByText("Vasishta", { selector: "strong" })).toBeTruthy();
});

test("a prompt that could not be read says so and offers no About Me", () => {
  render(<EmptyTranscript model="m" prompt={null} />);
  expect(screen.getByText(/couldn.t be read\. What you write is still sent/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "About Me" })).toBeNull();
});

test("the dialog with no prompt says the agent may be down", () => {
  render(<StandingPromptDialog prompt={null} open onOpenChange={() => {}} />);
  expect(screen.getByText(/the agent may be down/)).toBeTruthy();
});
