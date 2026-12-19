// Cron schedules read back as plain English, and odd ones left as written.
import { expect, test } from "bun:test";
import { cronToEnglish } from "@/lib/cron";

test("common schedules read as English", () => {
  expect(cronToEnglish("* * * * *")).toBe("every minute");
  expect(cronToEnglish("*/1 * * * *")).toBe("every minute");
  expect(cronToEnglish("*/5 * * * *")).toBe("every 5 minutes");
  expect(cronToEnglish("0 * * * *")).toBe("hourly");
  expect(cronToEnglish("0 */1 * * *")).toBe("hourly");
  expect(cronToEnglish("0 */3 * * *")).toBe("every 3 hours");
  expect(cronToEnglish("15 * * * *")).toBe("hourly at :15");
  expect(cronToEnglish("5 9 * * *")).toBe("daily at 09:05");
  expect(cronToEnglish("30 18 * * 1")).toBe("weekly on Monday at 18:30");
});

test("an unusual or malformed schedule comes back unchanged", () => {
  expect(cronToEnglish("0 9 1 * *")).toBe("0 9 1 * *");
  expect(cronToEnglish("not a cron")).toBe("not a cron");
  expect(cronToEnglish("30 18 * * 9")).toBe("weekly on 9 at 18:30");
});
