// A list's foot band says where you are in the whole and steps between pages.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { ListFooter } from "@/components/app/list-footer";

function pageHref(page: number) {
  return `/services?page=${page}`;
}

test("a middle page names its rows and links both ways", () => {
  render(<ListFooter page={2} pages={16} perPage={10} total={151} noun="services" href={pageHref} />);
  expect(screen.getByText("11–20 of 151 services")).toBeTruthy();
  expect(screen.getByText("2 / 16")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Previous page" }).getAttribute("href")).toBe("/services?page=1");
  expect(screen.getByRole("link", { name: "Next page" }).getAttribute("href")).toBe("/services?page=3");
});

test("the first page cannot go back and the last cannot go on", () => {
  const { rerender } = render(<ListFooter page={1} pages={2} perPage={10} total={15} noun="chats" href={pageHref} />);
  expect((screen.getByRole("button", { name: "Previous page" }) as HTMLButtonElement).disabled).toBe(true);
  rerender(<ListFooter page={2} pages={2} perPage={10} total={15} noun="chats" href={pageHref} />);
  expect(screen.getByText("11–15 of 15 chats")).toBeTruthy();
  expect((screen.getByRole("button", { name: "Next page" }) as HTMLButtonElement).disabled).toBe(true);
});

test("an empty list says so and shows no pager", () => {
  render(<ListFooter page={1} pages={1} perPage={10} total={0} noun="tools" href={pageHref} />);
  expect(screen.getByText("No tools")).toBeTruthy();
  expect(screen.queryByRole("navigation")).toBeNull();
});
