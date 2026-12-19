// The workspaces: each holds its windows, one in view; the numbers name them and say where the agent works or waits.
import { expect, test } from "bun:test";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { BEHIND, Numbers, Space, useBehind } from "@/components/os/workspace";

test("a workspace behind is hidden from the user and marked so", () => {
  render(
    <>
      <Space n={1} behind={false}>
        <p>front</p>
      </Space>
      <Space n={2} behind>
        <p>back</p>
      </Space>
    </>,
  );
  const back = document.querySelector("[data-os-workspace='2']")!;
  expect(back.hasAttribute("data-os-behind")).toBe(true);
  expect(back.getAttribute("aria-hidden")).toBe("true");
  expect(back.className).toContain(BEHIND);
  expect(screen.getByText("front").closest("[data-os-behind]")).toBeNull();
});

test("the numbers say which is in view, where the agent works and where it waits, and a press goes there", () => {
  const went: number[] = [];
  render(
    <TooltipProvider>
      <Numbers all={[1, 2, 3]} at={1} working={new Set([2])} waiting={new Set([3])} onGo={(n) => went.push(n)} />
    </TooltipProvider>,
  );
  expect(screen.getByRole("button", { name: "Workspace 1" }).getAttribute("aria-current")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "Workspace 2, Vasishta is working" }));
  fireEvent.click(screen.getByRole("button", { name: "Workspace 3, waiting for you" }));
  expect(went).toEqual([2, 3]);
});

test("while only a workspace behind has a menu open, a press in view is not heard by it", () => {
  const behind = document.createElement("div");
  behind.setAttribute("data-os-behind", "");
  const menu = document.createElement("div");
  menu.setAttribute("role", "menu");
  menu.setAttribute("data-state", "open");
  behind.append(menu);
  const front = document.createElement("button");
  document.body.append(behind, front);
  const heard: string[] = [];
  const { unmount } = renderHook(() => useBehind());
  const listen = () => heard.push("menu");
  document.addEventListener("pointerdown", listen);
  front.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  menu.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  expect(heard).toEqual(["menu"]);
  document.removeEventListener("pointerdown", listen);
  unmount();
  document.body.innerHTML = "";
});

test("a Tab press makes the workspaces behind inert only while the focus moves", async () => {
  const behind = document.createElement("div");
  behind.setAttribute("data-os-behind", "");
  document.body.append(behind);
  const { unmount } = renderHook(() => useBehind());
  const tab = new KeyboardEvent("keydown", { key: "Tab" });
  Object.defineProperty(tab, "isTrusted", { value: true });
  window.dispatchEvent(tab);
  expect(behind.inert).toBe(true);
  await act(() => new Promise((done) => setTimeout(done, 0)));
  expect(behind.inert).toBe(false);
  unmount();
  document.body.innerHTML = "";
});
