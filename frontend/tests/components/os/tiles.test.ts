// Windows side by side beside the chat: the chat keeps the left, the windows share the rest.
import { expect, test } from "bun:test";
import { chatRoom, tileAt } from "@/components/os/tiles";

test("the chat ends where the windows' share begins", () => {
  expect(chatRoom("0px")).toBe("calc(0px + (100% - 0px) * 0.6)");
});

test("one window alone takes the whole of the windows' share", () => {
  expect(tileAt(0, 1, "0px")).toEqual({
    left: "calc((100% - 0px) * 0.4 + 4px)",
    width: "calc((100% - 0px) * 0.6 - 8px)",
    top: "calc(100% * 0 + 4px)",
    height: "calc(100% / 1 - 8px)",
  });
});

test("from four windows they stand in two columns, the last alone taking its row", () => {
  const second = tileAt(1, 5, "0px");
  expect(second.left).toBe("calc((100% - 0px) * 0.7 + 4px)");
  expect(second.width).toBe("calc((100% - 0px) * 0.3 - 8px)");
  const last = tileAt(4, 5, "0px");
  expect(last.width).toBe("calc((100% - 0px) * 0.6 - 8px)");
  expect(last.top).toBe(`calc(100% * ${2 / 3} + 4px)`);
});
