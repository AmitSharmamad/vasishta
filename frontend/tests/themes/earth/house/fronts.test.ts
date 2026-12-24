// The words of a memory, broken into the lines of its note.
import { expect, test } from "bun:test";
import { linesOf } from "@/themes/earth/house/fronts";

const upTo = (most: number) => (line: string) => line.length <= most;

test("words go on the next line when they no longer fit", () => {
  expect(linesOf("Claire likes blue bowls", upTo(12), 5)).toEqual(["Claire likes", "blue bowls"]);
});
test("a word longer than a line stands by itself, and nothing is no line", () => {
  expect(linesOf("a extraordinarily b", upTo(5), 5)).toEqual(["a", "extraordinarily", "b"]);
  expect(linesOf("  ", upTo(5), 5)).toEqual([]);
});
test("more than there is room for ends with an ellipsis", () => {
  expect(linesOf("one two three four", upTo(5), 2)).toEqual(["one", "two…"]);
});
