// The chats running now: one read of the server's list shared by every reader, closed with the last.
import { expect, test } from "bun:test";
import { renderHook, waitFor } from "@testing-library/react";
import { answer, asked } from "../fetch";
import { useRunning } from "@/lib/processes";

function openStream(text: string): Response {
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(text));
    },
  });
  return new Response(body, { headers: { "content-type": "text/event-stream" } });
}

test("every reader shares one read of the running chats", async () => {
  answer("/api/agent/ps", () => openStream('data: [{"chat":"c1"}]\n\n'));
  const first = renderHook(() => useRunning());
  const second = renderHook(() => useRunning());
  await waitFor(() => expect(first.result.current.map((row) => row.chat)).toEqual(["c1"]));
  expect(second.result.current).toBe(first.result.current);
  expect(asked).toHaveLength(1);
  first.unmount();
  second.unmount();
});
