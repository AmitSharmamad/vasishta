// Opening an address from code: the desktop routes it when there is one, else Next follows it or a new tab opens.
import { expect, spyOn, test } from "bun:test";
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { DesktopOpen, linkTo, useOnDesktop, useOpenHref } from "@/components/os/open";
import { router } from "../../next";

test("on a plain page an address is pushed to the router", () => {
  const { result } = renderHook(() => useOpenHref());
  result.current("/memories");
  expect(router.pushed).toEqual(["/memories"]);
});

test("on a plain page a fresh address opens a new browser tab", () => {
  const opened = spyOn(window, "open").mockImplementation(() => null);
  const { result } = renderHook(() => useOpenHref());
  result.current("/memories", true);
  expect(opened).toHaveBeenCalledWith("/memories", "_blank", "noopener");
  expect(router.pushed).toEqual([]);
  opened.mockRestore();
});

test("on the desktop the desktop opens it", () => {
  const asked: [string, boolean][] = [];
  const desk = (href: string, fresh: boolean) => {
    asked.push([href, fresh]);
  };
  const wrapper = ({ children }: { children: ReactNode }) => <DesktopOpen.Provider value={desk}>{children}</DesktopOpen.Provider>;
  const { result } = renderHook(() => ({ open: useOpenHref(), on: useOnDesktop() }), { wrapper });
  result.current.open("/clock", true);
  expect(asked).toEqual([["/clock", true]]);
  expect(result.current.on).toBe(true);
});

test("off the desktop useOnDesktop says so", () => {
  const { result } = renderHook(() => useOnDesktop());
  expect(result.current).toBe(false);
});

test("a link to hand on is absolute on this origin", () => {
  expect(linkTo("/memories?q=1")).toBe("http://localhost:3000/memories?q=1");
});
