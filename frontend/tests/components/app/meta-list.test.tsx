// Label and value pairs read as a description list, a value in mono when asked.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { MetaList } from "@/components/app/meta-list";

test("each pair is a term and its value, mono only when asked", () => {
  render(
    <MetaList
      items={[
        ["Name", "Calendar"],
        ["Id", "svc_42", { mono: true }],
      ]}
    />,
  );
  expect(screen.getByText("Name").tagName).toBe("DT");
  expect(screen.getByText("Calendar").className).not.toContain("font-mono");
  expect(screen.getByText("svc_42").className).toContain("font-mono");
});
