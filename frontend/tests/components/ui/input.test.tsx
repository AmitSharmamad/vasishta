// The input passes typing and its props through to the field.
import { expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { Input } from "@/components/ui/input";

test("an input reports what is typed and keeps its type", () => {
  const typed: string[] = [];
  render(<Input type="email" aria-label="Email" onChange={(event) => typed.push(event.target.value)} />);
  const field = screen.getByLabelText("Email");
  fireEvent.change(field, { target: { value: "a@b.test" } });
  expect(typed).toEqual(["a@b.test"]);
  expect(field.getAttribute("type")).toBe("email");
});
