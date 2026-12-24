// Which things the focus goes to: those that are clear to see, from the left.
import { afterEach, expect, test } from "bun:test";
import { focusNext } from "@/themes/earth/use-view";

afterEach(() => document.body.replaceChildren());

test("the focus goes to what is clear, a thing in the house too, and passes what is hidden or faint", () => {
  document.body.innerHTML = `<div id="desk">
    <button data-earth-choice id="hidden" style="visibility: hidden"></button>
    <button data-earth-choice id="faint" style="opacity: 0.1"></button>
    <button data-earth-choice id="desktop" style="opacity: 1"></button>
    <button data-earth-choice id="app"></button>
  </div>`;
  const desk = document.getElementById("desk");
  const seen = [1, 2, 3].map(() => {
    focusNext(desk, 1);
    return document.activeElement?.id;
  });
  expect(seen).toEqual(["desktop", "app", "desktop"]);
});
