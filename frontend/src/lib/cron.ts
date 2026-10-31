// Best-effort cron → English for the shapes an operator actually registers; a
// clock's schedule is its identity, and nobody parses `*/2 * * * *` at a glance.
// Standard 5-field cron (minute hour day-of-month month day-of-week). Anything
// unusual falls back to the raw expression — never a wrong paraphrase.
const DOW = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

export function cronToEnglish(schedule: string): string {
  const parts = schedule.trim().split(/\s+/);
  if (parts.length !== 5) return schedule;
  const [min, hour, dom, mon, dow] = parts;
  const wildRest = dom === "*" && mon === "*" && dow === "*";
  const stepMin = /^\*\/(\d+)$/.exec(min);
  const stepHour = /^\*\/(\d+)$/.exec(hour);
  const numMin = /^\d{1,2}$/.test(min);
  const numHour = /^\d{1,2}$/.test(hour);
  const hhmm = () => `${hour.padStart(2, "0")}:${min.padStart(2, "0")}`;

  // minute-grain
  if (min === "*" && hour === "*" && wildRest) return "every minute";
  if (stepMin && hour === "*" && wildRest) {
    const n = Number(stepMin[1]);
    return n === 1 ? "every minute" : `every ${n} minutes`;
  }
  // hour-grain
  if (min === "0" && hour === "*" && wildRest) return "hourly";
  if (min === "0" && stepHour && wildRest) {
    const n = Number(stepHour[1]);
    return n === 1 ? "hourly" : `every ${n} hours`;
  }
  if (numMin && hour === "*" && wildRest) return `hourly at :${min.padStart(2, "0")}`;
  // day-grain and up
  if (numMin && numHour && wildRest) return `daily at ${hhmm()}`;
  if (numMin && numHour && dom === "*" && mon === "*" && /^\d$/.test(dow)) {
    return `weekly on ${DOW[Number(dow)] ?? dow} at ${hhmm()}`;
  }

  return schedule;
}
