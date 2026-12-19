// A held turn's calls read off the request, a tool's own review kept, and the decisions checked.
import { expect, test } from "bun:test";
import { decisionsOk, permissionCallsOf, reviewOf } from "@/lib/permission";

test("a tool's own review is kept, the stock line is not", () => {
  expect(reviewOf("install", "  Installs github  ")).toBe("Installs github");
  expect(reviewOf("schedule", "Tool call needs your approval\n{...}")).toBeUndefined();
  expect(reviewOf("rest", 3)).toBeUndefined();
});

test("a document's summary is a request's review, but a database table's is not", () => {
  expect(reviewOf("rest", "Create Event")).toBe("Create Event");
  expect(reviewOf("grpc", "Make a payment")).toBe("Make a payment");
  expect(reviewOf("postgres", "One row per order")).toBeUndefined();
  expect(reviewOf("mongodb", "One document per customer")).toBeUndefined();
});

test("the calls come in the order the decisions go back", () => {
  expect(
    permissionCallsOf({
      action_requests: [{ name: "install", args: { specs: [] }, description: "Installs github" }, null],
    }),
  ).toEqual([
    { tool: "install", args: { specs: [] }, review: "Installs github" },
    { tool: "a tool", args: {} },
  ]);
  expect(permissionCallsOf({})).toEqual([]);
});

test("decisions are one or more of approve and reject", () => {
  expect(decisionsOk(["approve", "reject"])).toBe(true);
  expect(decisionsOk([])).toBe(false);
  expect(decisionsOk(["maybe"])).toBe(false);
  expect(decisionsOk("approve")).toBe(false);
});
