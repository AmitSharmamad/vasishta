// Days and times as the calendar counts them: a day is `2026-12-07`, a time is
// minutes from its midnight, both in the browser's own time zone. Weeks start on Monday.

export const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
export const DAY_MINUTES = 24 * 60;

const two = (n: number) => String(n).padStart(2, "0");
export const dayOf = (d: Date) => `${String(d.getFullYear()).padStart(4, "0")}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
export const minutesOf = (d: Date) => d.getHours() * 60 + d.getMinutes();

export function date(day: string, minutes = 0): Date {
  const [y = 0, m = 1, d = 1] = day.split("-").map(Number);
  return new Date(y, m - 1, d, 0, minutes);
}

export const add = (day: string, days: number) => {
  const d = date(day);
  d.setDate(d.getDate() + days);
  return dayOf(d);
};

/** The first of the month `months` away from this day's. */
export const monthOf = (day: string, months = 0) => {
  const d = date(`${day.slice(0, 8)}01`);
  d.setMonth(d.getMonth() + months);
  return dayOf(d);
};

/** Whole days from one day to another; rounded, since a clock change makes a day 23 or 25 hours. */
export const gap = (from: string, to: string) => Math.round((date(to).getTime() - date(from).getTime()) / 86_400_000);

/** Monday is 0, Sunday 6. */
export const weekday = (day: string) => (date(day).getDay() + 6) % 7;
export const monday = (day: string) => add(day, -weekday(day));
export const days = (from: string, count: number) => Array.from({ length: count }, (_, i) => add(from, i));

export const said = (day: string, how: Intl.DateTimeFormatOptions) => date(day).toLocaleDateString("en-GB", how);
export const clock = (minutes: number) => `${two(Math.floor(minutes / 60) % 24)}:${two(minutes % 60)}`;
export const minutes = (time: string) => {
  const [h = 0, m = 0] = time.split(":").map(Number);
  return h * 60 + m;
};
