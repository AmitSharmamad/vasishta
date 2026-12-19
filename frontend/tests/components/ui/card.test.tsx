// A card's parts each hold what they are given, marked by their slot.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";

test("every part of a card shows its content in its own slot", () => {
  render(
    <Card>
      <CardHeader>
        <CardTitle>Calendar</CardTitle>
        <CardDescription>Your events</CardDescription>
        <CardAction>Edit</CardAction>
      </CardHeader>
      <CardContent>Three events today</CardContent>
      <CardFooter>Updated now</CardFooter>
    </Card>,
  );
  const slots: Array<[string, string]> = [
    ["Calendar", "card-title"],
    ["Your events", "card-description"],
    ["Edit", "card-action"],
    ["Three events today", "card-content"],
    ["Updated now", "card-footer"],
  ];
  for (const [text, slot] of slots) {
    expect(screen.getByText(text).getAttribute("data-slot")).toBe(slot);
  }
  expect(screen.getByText("Calendar").closest("[data-slot=card]")).toBeTruthy();
});
