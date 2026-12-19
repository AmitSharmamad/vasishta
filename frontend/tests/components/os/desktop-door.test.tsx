// With the desktop on, a chat page goes to the desktop: a new chat to /os, a kept one to /os?chat=.
import { expect, test } from "bun:test";
import { render } from "@testing-library/react";
import { DesktopDoor } from "@/components/os/desktop-door";
import { router, routerState } from "../../next";

test("a kept chat's page goes to that chat on the desktop", () => {
  routerState.pathname = "/chat/abc";
  render(<DesktopDoor />);
  expect(router.pushed).toEqual(["/os?chat=abc"]);
});

test("a new chat's page goes to the bare desktop", () => {
  routerState.pathname = "/chat/new";
  render(<DesktopDoor />);
  expect(router.pushed).toEqual(["/os"]);
});

test("a run review and other pages stay where they are", () => {
  routerState.pathname = "/chat/abc/review";
  const first = render(<DesktopDoor />);
  first.unmount();
  routerState.pathname = "/memories";
  render(<DesktopDoor />);
  expect(router.pushed).toEqual([]);
});
