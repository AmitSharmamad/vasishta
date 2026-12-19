// The spotlight: before a word the latest chats and apps; as you type, ask the agent, the apps and chats that match, the applications and what services can do.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ChatRow } from "@/lib/agent";
import { Icons } from "@/lib/icons";
import { DesktopOpen } from "@/components/os/open";
import { Spotlight } from "@/components/os/spotlight";
import { answer, json } from "../../fetch";

const CHATS: ChatRow[] = [
  { id: "a", name: "Tea plans", at: "2026-12-19T10:00:00Z", started: "2026-12-19T09:00:00Z" },
  { id: "b", name: "Trip to Goa", at: "2026-12-18T10:00:00Z", started: "2026-12-18T09:00:00Z" },
];

const APPS = [
  { href: "/terminal", label: "Terminal", Icon: Icons.Bash },
  { href: "/clock", label: "Clock", Icon: Icons.Timer },
];

function renderSpotlight() {
  const said: string[] = [];
  const { container } = render(<Spotlight chats={CHATS} apps={APPS} onOpen={(href) => said.push(`open ${href}`)} onClose={() => said.push("close")} />);
  return { said, ground: container.firstElementChild! };
}

test("before a word it lists the recent chats and the apps, and a pick opens it", () => {
  const { said } = renderSpotlight();
  expect(screen.getByText("Recent chats")).toBeTruthy();
  expect(screen.getByRole("option", { name: "Trip to Goa" })).toBeTruthy();
  fireEvent.click(screen.getByRole("option", { name: "Terminal" }));
  expect(said).toEqual(["close", "open /terminal"]);
});

test("typed words first ask the agent, then the apps and chats whose names match", () => {
  const { said } = renderSpotlight();
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "t" } });
  expect(screen.getByRole("option", { name: "Ask Vasishta “t”" })).toBeTruthy();
  expect(screen.getByRole("option", { name: "Terminal" })).toBeTruthy();
  expect(screen.getByRole("option", { name: "Tea plans" })).toBeTruthy();
  fireEvent.click(screen.getByRole("option", { name: "Ask Vasishta “t”" }));
  expect(said).toEqual(["close", "open /chat/new?draft=t&send=1"]);
});

test("the applications and what services can do come from the server once the typing settles", async () => {
  answer("GET /services", json({ count: 1, total: 1, offset: 0, services: [{ name: "github" }] }));
  answer("GET /search", json({ hits: [{ id: "doc1", service: "github", key: "GET /issues", searchable: "List issues", score: 1 }] }));
  const { said } = renderSpotlight();
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "issues" } });
  const app = await screen.findByRole("option", { name: /github/ }, { timeout: 1000 });
  await waitFor(() => expect(screen.getByText("GET /issues")).toBeTruthy());
  expect(screen.queryByText("Apps")).toBeNull();
  fireEvent.click(app);
  expect(said).toEqual(["close", "open /applications?service=github"]);
});

test("a chat picked opens its address", () => {
  const { said } = renderSpotlight();
  fireEvent.click(screen.getByRole("option", { name: "Tea plans" }));
  expect(said).toEqual(["close", "open /chat/a"]);
});

test("Escape closes it, and so does a press outside the box", () => {
  const { said, ground } = renderSpotlight();
  fireEvent.keyDown(screen.getByRole("combobox"), { key: "Escape" });
  fireEvent.pointerDown(ground);
  expect(said).toEqual(["close", "close"]);
});

test("a result's menu opens it in a new window on the desktop", () => {
  const opened: [string, boolean][] = [];
  render(
    <DesktopOpen.Provider value={(href, fresh) => opened.push([href, fresh])}>
      <Spotlight chats={CHATS} apps={APPS} onOpen={() => {}} onClose={() => {}} />
    </DesktopOpen.Provider>,
  );
  fireEvent.contextMenu(screen.getByRole("option", { name: "Clock" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Open in new window" }));
  expect(opened).toEqual([["/clock", true]]);
});
