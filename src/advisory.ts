import { getOvernightHours, HOUR_MS } from "./overnight-window.js";

export type HourlyReading = {
  timestamp: number;
  tempDegC: number;
};

export type Forecast = {
  issuedAtMs: number;
  readings: HourlyReading[];
};

type MissingRange = { startMs: number; endMs: number };

export type Advisory =
  | { action: "AC_ON" | "AC_OFF"; peakC: number; peakAtMs: number; missing: MissingRange[] }
  | { action: "MANUAL_CHECK"; reason: string; missing?: MissingRange[] };

const MAX_FORECAST_AGE_MS = 12 * HOUR_MS;
const ON_THRESHOLD_C = 25;

export function evaluateForecast(
  closingDate: string,
  forecast: Forecast,
  nowMs: number,
  maxAgeMs = MAX_FORECAST_AGE_MS,
): Advisory {
  const expectedHours = getOvernightHours(closingDate);
  const ageMs = nowMs - forecast.issuedAtMs;

  if (!Number.isFinite(ageMs) || ageMs < 0 || ageMs > maxAgeMs) {
    return {
      action: "MANUAL_CHECK",
      reason: "The outdoor forecast issue time is invalid, in the future, or too old.",
    };
  }

  const expected = new Set(expectedHours);
  const tempsByHour = new Map<number, number | null>();

  for (const { timestamp, tempDegC } of forecast.readings) {
    if (!expected.has(timestamp) || !Number.isFinite(tempDegC)) continue;

    const previous = tempsByHour.get(timestamp);
    // Agreeing copies are harmless. Conflicting copies leave the hour unknown.
    tempsByHour.set(timestamp, previous === undefined || previous === tempDegC ? tempDegC : null);
  }

  const missing: MissingRange[] = [];
  let peak: HourlyReading | undefined;

  for (const hour of expectedHours) {
    const tempDegC = tempsByHour.get(hour);
    if (tempDegC == null) {
      const lastRange = missing[missing.length - 1];
      if (lastRange && lastRange.endMs + HOUR_MS === hour) {
        lastRange.endMs = hour;
      } else {
        missing.push({ startMs: hour, endMs: hour });
      }
    } else if (!peak || tempDegC > peak.tempDegC) {
      peak = { timestamp: hour, tempDegC };
    }
  }

  if (!peak || (peak.tempDegC <= ON_THRESHOLD_C && missing.length > 0)) {
    return {
      action: "MANUAL_CHECK",
      reason: peak
        ? "The available temperature readings are 25°C or below, but gaps in data are inconclusive."
        : "No temperature readings are available for the required period.",
      missing,
    };
  }

  return {
    action: peak.tempDegC > ON_THRESHOLD_C ? "AC_ON" : "AC_OFF",
    peakC: peak.tempDegC,
    peakAtMs: peak.timestamp,
    missing,
  };
}
