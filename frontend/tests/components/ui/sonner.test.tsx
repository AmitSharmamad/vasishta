// The toaster shows a toast's words when one is raised.
import { expect, test } from "bun:test";
import { act, render, screen } from "@testing-library/react";
import { toast } from "sonner";
import { Toaster } from "@/components/ui/sonner";

test("a raised toast shows its message", async () => {
  render(<Toaster />);
  act(() => {
    toast.success("Link copied");
  });
  expect(await screen.findByText("Link copied")).toBeTruthy();
  act(() => {
    toast.dismiss();
  });
});
