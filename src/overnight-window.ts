import { DateTime } from "luxon";

export const MELBOURNE_ZONE = "Australia/Melbourne";
export const HOUR_MS = 60 * 60 * 1_000;

const CLINIC_HOURS = {
  weekday: { opens: 8, closes: 18 },
  weekend: { opens: 8, closes: 16 },
};

function hoursFor(day: DateTime) {
  return day.weekday >= 6 ? CLINIC_HOURS.weekend : CLINIC_HOURS.weekday;
}

export function melbourneTime(timestamp: number): DateTime {
  return DateTime.fromMillis(timestamp, { zone: MELBOURNE_ZONE });
}

export function closingHour(day: DateTime): number {
  return hoursFor(day).closes;
}

export function getOvernightHours(closingDate: string): number[] {
  const day = DateTime.fromISO(closingDate, { zone: MELBOURNE_ZONE });

  if (!day.isValid || day.toISODate() !== closingDate) {
    throw new Error("Closing date not valid");
  }

  const nextDay = day.plus({ days: 1 });
  const startMs = day.set({ hour: closingHour(day) }).toMillis();
  const endMs = nextDay.set({ hour: hoursFor(nextDay).opens }).toMillis();
  const hours: number[] = [];

  // Step through elapsed hours so repeated local times remain distinct.
  for (let hour = startMs; hour <= endMs; hour += HOUR_MS) {
    hours.push(hour);
  }

  return hours;
}
