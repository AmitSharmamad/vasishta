// The app-wide viewer shows what is open, closes on its button, and closes a file when the page changes.
import { afterEach, expect, test } from "bun:test";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { NowViewing } from "@/components/chat/now-viewing";
import type { Attachment } from "@/lib/chat-stream";
import { showFile, unshelve } from "@/lib/viewer";
import { routerState } from "../../next";

const PICTURE: Attachment = { staged_file: "staged/view.png", content_type: "image/png", bytes: 10, name: "view.png" };

afterEach(() => {
  act(() => {
    showFile("viewing-test", null);
    unshelve("viewing-test", PICTURE.staged_file);
  });
});

test("nothing open shows nothing", () => {
  const { container } = render(<NowViewing />);
  expect(container.innerHTML).toBe("");
});

test("an open file shows on the stage and closes on its button", async () => {
  act(() => showFile("viewing-test", PICTURE, { view: "Image" }));
  render(<NowViewing />);
  expect(await screen.findByRole("region", { name: "Stage" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Close the stage" }));
  expect(screen.queryByRole("region", { name: "Stage" })).toBeNull();
});

test("going to another page closes a file that is not media", async () => {
  routerState.pathname = "/chat/viewing-test";
  act(() => showFile("viewing-test", PICTURE, { view: "Image" }));
  const { rerender } = render(<NowViewing />);
  expect(await screen.findByRole("region", { name: "Stage" })).toBeTruthy();
  routerState.pathname = "/os";
  rerender(<NowViewing />);
  expect(screen.queryByRole("region", { name: "Stage" })).toBeNull();
});
