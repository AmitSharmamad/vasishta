// A label names the field it is for.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { Label } from "@/components/ui/label";

test("a label names its field", () => {
  render(
    <>
      <Label htmlFor="name">Name</Label>
      <input id="name" />
    </>,
  );
  expect(screen.getByLabelText("Name").id).toBe("name");
});
