// A snippet's search terms are made bold as whole words, and terms too short to matter are left alone.
import { expect, test } from "bun:test";
import { render } from "@testing-library/react";
import { emphasize } from "@/components/vasishta/results";

test("a term lights up the whole word it starts", () => {
  const { container } = render(<p>{emphasize("Send messages to a channel.", ["message"])}</p>);
  expect(container.querySelector("b")?.textContent).toBe("messages");
  expect(container.textContent).toBe("Send messages to a channel.");
});

test("every match is marked, whatever its case", () => {
  const { container } = render(<p>{emphasize("Refund one REFUND and refunds", ["refund"])}</p>);
  expect([...container.querySelectorAll("b")].map((b) => b.textContent)).toEqual(["Refund", "REFUND", "refunds"]);
});

test("terms under three letters change nothing", () => {
  expect(emphasize("an id", ["an", "id"])).toBe("an id");
});

test("a term with signs in it is matched as written", () => {
  const { container } = render(<p>{emphasize("cost is c++ code", ["c++"])}</p>);
  expect(container.textContent).toBe("cost is c++ code");
});
