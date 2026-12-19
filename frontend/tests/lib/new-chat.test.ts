// Opening a fresh chat in place: the address moves, or a count of fresh chats does, and the page never reloads.
import "@/components/os/apps";
import { afterEach, expect, test } from "bun:test";
import { act, renderHook } from "@testing-library/react";
import { router } from "../next";
import { nameStartedChat, openNewChat, useFreshChats } from "@/lib/new-chat";

type Router = Parameters<typeof openNewChat>[0];

afterEach(() => {
  window.history.replaceState(null, "", "/");
});

function at(path: string) {
  window.history.replaceState(null, "", path);
}

test("a chat started at the new chat door takes its id into the address", () => {
  const renamed: string[] = [];
  at("/chat/new");
  nameStartedChat("c 1", (path) => renamed.push(path));
  at("/os");
  nameStartedChat("c2", (path) => renamed.push(path));
  at("/os?chat=c3");
  nameStartedChat("c4", (path) => renamed.push(path));
  expect(renamed).toEqual(["/chat/c%201", "/chat/c2"]);
});

test("on the desktop New clears the chat in place, with a draft in the box", () => {
  const { result } = renderHook(() => useFreshChats());
  const before = result.current;
  at("/os?chat=c1");
  act(() => openNewChat(router as unknown as Router, "hello"));
  expect(window.location.pathname + window.location.search).toBe("/os?draft=hello");
  expect(result.current).toBe(before + 1);
});

test("already at the door New counts a fresh chat, and a renamed chat goes back to the door", () => {
  const { result } = renderHook(() => useFreshChats());
  const before = result.current;
  at("/chat/new");
  act(() => openNewChat(router as unknown as Router));
  expect(result.current).toBe(before + 1);
  nameStartedChat("c9", (path) => at(path));
  act(() => openNewChat(router as unknown as Router));
  expect(window.location.pathname).toBe("/chat/new");
  expect(result.current).toBe(before + 1);
});

test("anywhere else New goes to the door", () => {
  at("/memories");
  openNewChat(router as unknown as Router);
  expect(router.pushed).toEqual(["/chat/new"]);
});
