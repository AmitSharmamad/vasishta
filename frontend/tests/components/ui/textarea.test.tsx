// The text area passes typing and its props through.
import { expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { Textarea } from "@/components/ui/textarea";

test("a text area reports what is typed", () => {
  const typed: string[] = [];
  render(<Textarea aria-label="Note" onChange={(event) => typed.push(event.target.value)} />);
  fireEvent.change(screen.getByLabelText("Note"), { target: { value: "hello" } });
  expect(typed).toEqual(["hello"]);
});
