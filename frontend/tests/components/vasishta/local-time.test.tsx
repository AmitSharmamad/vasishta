// A time is shown in the viewer's own zone, as a stamp or as a distance from now that turns into a date past a week.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { LocalTime, localStamp } from "@/components/vasishta/local-time";

const NOW = new Date("2026-10-22T12:00:00");
const now = Math.floor(NOW.getTime() / 1000);

beforeEach(() => {
  setSystemTime(NOW);
});

afterEach(() => {
  setSystemTime();
});

function said(seconds: number): string {
  const { unmount } = render(<LocalTime seconds={seconds} relative />);
  const text = screen.getByRole("time").textContent ?? "";
  unmount();
  return text;
}

test("a stamp reads day, month, year and the local time", () => {
  expect(localStamp(now)).toBe("22 Oct 2026, 12:00");
  render(<LocalTime seconds={now} className="t" />);
  expect(screen.getByRole("time").textContent).toBe("22 Oct 2026, 12:00");
  expect(screen.getByRole("time").getAttribute("title")).toBeNull();
});

test("a relative time says how far, past or ahead", () => {
  expect(said(now - 10)).toBe("just now");
  expect(said(now + 10)).toBe("in a moment");
  expect(said(now - 300)).toBe("5 min ago");
  expect(said(now + 7200)).toBe("in 2 h");
  expect(said(now - 3 * 86400)).toBe("3 d ago");
});

test("past a week a relative time is the date, with the stamp in its title", () => {
  render(<LocalTime seconds={now - 10 * 86400} relative />);
  expect(screen.getByRole("time").textContent).toBe("12 Oct 2026");
  expect(screen.getByRole("time").getAttribute("title")).toBe("12 Oct 2026, 12:00");
});
