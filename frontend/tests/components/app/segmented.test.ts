// The chosen segment is raised on the track; the others stay muted.
import { expect, test } from "bun:test";
import { SEGMENTED, segment } from "@/components/app/segmented";

test("the chosen segment wears the raised look", () => {
  expect(segment(true)).toContain("bg-background");
  expect(segment(true)).not.toContain("text-muted-foreground");
});

test("a segment not chosen is muted", () => {
  expect(segment(false)).toContain("text-muted-foreground");
  expect(segment(false)).not.toContain("ring-1");
});

test("the track is an inline row", () => {
  expect(SEGMENTED).toContain("inline-flex");
});
