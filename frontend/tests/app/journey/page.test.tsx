// The timeline page: the chats over time, or why it could not be read.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { isValidElement } from "react";
import { render, screen } from "@testing-library/react";
import { answer, json } from "../../fetch";
import JourneyPage from "@/app/journey/page";
import { JourneyTimeline } from "@/components/vasishta/journey";

function timeline(element: unknown): Record<string, unknown> | null {
  if (!isValidElement<{ children?: unknown }>(element)) return null;
  if (element.type === JourneyTimeline) return element.props as Record<string, unknown>;
  const children = element.props.children;
  const list = Array.isArray(children) ? children : [children];
  for (const child of list) {
    const found = timeline(child);
    if (found) return found;
  }
  return null;
}

const STORY = { chats: [], memories: [], seen: [], cited: [], links: [] };

test("the timeline opens on the day the address names, when it is a day", async () => {
  answer("/journey", json(STORY));
  expect(timeline(await JourneyPage({ searchParams: Promise.resolve({ day: "2026-12-01" }) }))).toEqual({ story: STORY, initialDay: "2026-12-01" });
  expect(timeline(await JourneyPage({ searchParams: Promise.resolve({ day: "someday" }) }))?.initialDay).toBeUndefined();
});

test("a timeline that cannot be read says so", async () => {
  render(await JourneyPage({ searchParams: Promise.resolve({}) }));
  expect(screen.getByText("Couldn’t load your timeline.")).toBeTruthy();
});
