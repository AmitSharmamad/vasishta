// A dialog opens from its trigger with its title and words, and closes from its close buttons.
import { expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

test("the trigger opens the dialog and the corner button closes it", async () => {
  render(
    <Dialog>
      <DialogTrigger>Rename</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Rename chat</DialogTitle>
          <DialogDescription>Give it a new name.</DialogDescription>
        </DialogHeader>
      </DialogContent>
    </Dialog>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Rename" }));
  const dialog = screen.getByRole("dialog", { name: "Rename chat" });
  expect(dialog.textContent).toContain("Give it a new name.");
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test("a footer's own close button closes an open dialog that has no corner button", async () => {
  render(
    <Dialog defaultOpen>
      <DialogContent showCloseButton={false}>
        <DialogTitle>Details</DialogTitle>
        <DialogDescription>About this run.</DialogDescription>
        <DialogFooter showCloseButton>
          <DialogClose>Done</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>,
  );
  expect(screen.getAllByRole("button", { name: "Close" }).length).toBe(1);
  expect(screen.getByRole("button", { name: "Done" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});
