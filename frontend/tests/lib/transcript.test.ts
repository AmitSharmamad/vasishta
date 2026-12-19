// The open chats' transcripts held in the page: named by their first message, folded one change at a time.
import { afterEach, expect, test } from "bun:test";
import { act, renderHook } from "@testing-library/react";
import { claim, forgetTranscript, nameOf, transcriptOf, unclaim, updateTranscript, useTranscript, useTranscriptName } from "@/lib/transcript";

afterEach(() => {
  forgetTranscript("t1");
  unclaim("t1");
});

test("a chat is named by its first message's first line, or the chat it continued", () => {
  expect(nameOf([])).toBe("");
  expect(nameOf([{ kind: "note", text: "x" }, { kind: "user", text: " Plan the trip \nmore" }])).toBe("Plan the trip");
  expect(nameOf([{ kind: "opening", chat: "c0", brief: "", pointers: [] }])).toBe("Continued from chat c0");
});

test("a fold is a fresh snapshot every reader sees, and no change leaves it be", () => {
  const { result } = renderHook(() => ({ transcript: useTranscript("t1"), name: useTranscriptName("t1") }));
  expect(result.current.transcript.loaded).toBe(false);
  act(() => updateTranscript("t1", (t) => ({ ...t, loaded: true, entries: [{ kind: "user", text: "hello" }] })));
  expect(result.current.name).toBe("hello");
  const kept = transcriptOf("t1");
  act(() => updateTranscript("t1", (t) => t));
  expect(transcriptOf("t1")).toBe(kept);
  act(() => forgetTranscript("t1"));
  expect(result.current.transcript.entries).toEqual([]);
  forgetTranscript("t1");
});

test("one view at a time follows a chat's running turn", () => {
  expect(claim("t1")).toBe(true);
  expect(claim("t1")).toBe(false);
  unclaim("t1");
  expect(claim("t1")).toBe(true);
});
