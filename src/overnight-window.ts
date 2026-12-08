import { DateTime } from "luxon";

const MELBOURNE_ZONE = "Australia/Melbourne";
const HOUR_MS = 60 * 60 * 1_000;

export function getOvernightHours(closingDate: string): number[] {
  const day = DateTime.fromISO(closingDate, { zone: MELBOURNE_ZONE });

  if (!day.isValid || day.toISODate() !== closingDate) {
    throw new Error("Closing date not valid");
  }

  const start = day.set({ hour: 18 })
  const end = day.plus({ day: 1 }).set({ hour: 8 });

  const startMs = start.toUTC().toMillis();
  const endMs = end.toUTC().toMillis();
  const hours: number[] = [];

  for (let hour = startMs; hour <= endMs; hour += HOUR_MS) {
    hours.push(hour);
  }

  return hours;
}