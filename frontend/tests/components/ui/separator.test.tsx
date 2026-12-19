// A separator lies flat by default and stands up when asked.
import { expect, test } from "bun:test";
import { render } from "@testing-library/react";
import { Separator } from "@/components/ui/separator";

test("a separator is horizontal unless told otherwise", () => {
  const { container } = render(
    <>
      <Separator />
      <Separator orientation="vertical" decorative={false} />
    </>,
  );
  const [flat, upright] = Array.from(container.querySelectorAll("[data-slot=separator]"));
  expect(flat?.getAttribute("data-orientation")).toBe("horizontal");
  expect(upright?.getAttribute("aria-orientation")).toBe("vertical");
});
