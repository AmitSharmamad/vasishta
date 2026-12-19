// A page read as words and controls: each control's role, name, value and the point to click it at.
import { afterEach, expect, test } from "bun:test";
import { look, nameOf } from "@/atty/look";

function boxed(element: Element, width = 100, height = 20) {
  element.getBoundingClientRect = () => new DOMRect(0, 0, width, height);
}

afterEach(() => {
  document.body.innerHTML = "";
});

function page(html: string) {
  document.body.innerHTML = html;
  for (const element of document.body.querySelectorAll("*")) boxed(element);
}

test("each control says its role, its name and what it holds", () => {
  page(`
    <button>Save</button>
    <a href="/x">Home</a>
    <input type="checkbox" aria-label="Agree" checked>
    <input type="password" aria-label="Secret" value="hunter2">
    <input type="submit" value="Send" title="Send it">
    <select aria-label="Size"><option>Small</option><option selected>Large</option></select>
    <textarea placeholder="Notes">hello</textarea>
    <div role="tab" aria-selected="true">Tab one</div>
    <div role="combobox" aria-label="Pick">Choice</div>
    <div contenteditable="true" aria-label="Rich">rich text</div>
    <summary>More</summary>
  `);
  const controls = [];
  for (const element of document.body.children) {
    const seenAt = look(document.body, (x, y) => (x === 50 && y === 10 ? element : null)).controls;
    controls.push(...seenAt.filter((one) => one.name === nameOf(element)));
  }
  expect(controls.map((one) => [one.role, one.name, one.value])).toEqual([
    ["button", "Save", null],
    ["link", "Home", null],
    ["checkbox", "Agree", "checked"],
    ["textbox", "Secret", null],
    ["button", "Send it", null],
    ["combobox", "Size", "Large"],
    ["textbox", "Notes", "hello"],
    ["tab", "Tab one", "selected"],
    ["combobox", "Pick", "Choice"],
    ["textbox", "Rich", "rich text"],
    ["button", "More", null],
  ]);
  expect(controls[0]).toMatchObject({ x: 50, y: 10 });
});

test("a control's name comes from aria-labelledby or its label", () => {
  page('<span id="who">Your name</span><input aria-labelledby="who"><label>Email <input id="mail"></label>');
  expect(nameOf(document.querySelector("input")!)).toBe("Your name");
  expect(nameOf(document.getElementById("mail")!)).toBe("Email");
});

test("a control that is disabled, covered or has no size is left out", () => {
  page('<button disabled>Off</button><button id="covered">Covered</button><button id="flat">Flat</button>');
  boxed(document.getElementById("flat")!, 0, 0);
  const other = document.createElement("p");
  for (const id of ["covered", "flat"]) {
    expect(look(document.body, () => (id === "covered" ? other : document.getElementById(id))).controls).toEqual([]);
  }
  const disabled = document.querySelector("button")!;
  expect(look(document.body, () => disabled).controls).toEqual([]);
});

test("a thing that only shows the hand is a control, and the page's text is told", () => {
  page('<div style="cursor:pointer" aria-label="Card">Card body</div>');
  const card = document.querySelector("div")!;
  const result = look(document.body, () => card);
  expect(result.text).toBe("Card body");
  expect(result.controls.map((one) => [one.role, one.name])).toEqual([["item", "Card"]]);
});

test("a field found through what holds it still counts, a button does not", () => {
  page('<div id="wrap"><input aria-label="Field"></div>');
  const wrap = document.getElementById("wrap");
  expect(look(document.body, () => wrap).controls.map((one) => one.name)).toEqual(["Field"]);
  page('<div id="wrap"><button>Inside</button></div>');
  const holder = document.getElementById("wrap");
  expect(look(document.body, () => holder).controls).toEqual([]);
});
