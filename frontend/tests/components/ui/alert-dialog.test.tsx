// An alert dialog asks before an action: its title, words, a picture, Cancel and the action.
import { expect, mock, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

function renderAsk(onDelete: () => void) {
  render(
    <AlertDialog>
      <AlertDialogTrigger>Delete</AlertDialogTrigger>
      <AlertDialogContent size="sm">
        <AlertDialogHeader>
          <AlertDialogMedia>!</AlertDialogMedia>
          <AlertDialogTitle>Delete this chat?</AlertDialogTitle>
          <AlertDialogDescription>It cannot be undone.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onDelete}>
            Delete chat
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
}

test("the trigger opens the question and the action runs and closes it", async () => {
  const deleted = mock(() => {});
  renderAsk(deleted);
  const dialog = screen.getByRole("alertdialog", { name: "Delete this chat?" });
  expect(dialog.getAttribute("data-size")).toBe("sm");
  expect(dialog.textContent).toContain("It cannot be undone.");
  expect(screen.getByText("!").getAttribute("data-slot")).toBe("alert-dialog-media");
  fireEvent.click(screen.getByRole("button", { name: "Delete chat" }));
  expect(deleted).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
});

test("Cancel closes the question without the action", async () => {
  const deleted = mock(() => {});
  renderAsk(deleted);
  fireEvent.click(screen.getByRole("button", { name: "Keep" }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(deleted).not.toHaveBeenCalled();
});
