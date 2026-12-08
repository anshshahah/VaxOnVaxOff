import { getOvernightHours } from "./overnight-window";

export type HourlyReading = {
  timestamp: number;
  tempDegC: number;
}

export type Forecast = {
  issuedAtMs: number;
  readings: HourlyReading[];
}

export type Advisory =
  | { action: "AC_ON" | "AC_OFF"; peakC: number; peakAtMs: number }
  | { action: "MANUAL_CHECK"; reason: string };

const DEFAULT_MAX_FORECAST_AGE_MS = 12 * 60 * 60 * 1_000;

export function evaluateForecast(
  closingDate: string,
  forecast: Forecast,
  nowMs: number,
  maxAgeMs = DEFAULT_MAX_FORECAST_AGE_MS
): Advisory {
  const expectedHours = getOvernightHours(closingDate);
  const ageMs = nowMs - forecast.issuedAtMs;

  if (!Number.isFinite(ageMs) || ageMs < 0 || ageMs > maxAgeMs) {
    return {
      action: "MANUAL_CHECK",
      reason: "The forecast issue time is invalid, in the future, or too old.",
    };
  }

  const expectedHourSet = new Set(expectedHours);
  const tempsByHour = new Map<number, number>();

  for (const reading of forecast.readings) {
    const { timestamp, tempDegC } = reading;

    if (!expectedHourSet.has(timestamp)) {
      continue;
    }

    if (tempsByHour.has(timestamp)) {
      return {
        action: "MANUAL_CHECK",
        reason: `Duplicate forecast reading at ${new Date(timestamp).toISOString()}.`,
      };
    }

    if (!Number.isFinite(tempDegC)) {
      return {
        action: "MANUAL_CHECK",
        reason: `Invalid temperature at ${new Date(timestamp).toISOString()}.`,
      };
    }

    tempsByHour.set(timestamp, tempDegC);
  }

  let peak: HourlyReading | undefined;

  for (const hour of expectedHours) {
    const tempDegC = tempsByHour.get(hour);

    if (tempDegC === undefined) {
      return {
        action: "MANUAL_CHECK",
        reason: `Missing forecast reading at ${new Date(hour).toISOString()}.`,
      };
    }

    if (peak === undefined || tempDegC > peak.tempDegC) {
      peak = { timestamp: hour, tempDegC };
    }
  }

  if (peak === undefined) {
    return {
      action: "MANUAL_CHECK",
      reason: "The overnight window contains no forecast hours.",
    };
  }

  return {
    action: decideFromPeak(peak.tempDegC),
    peakC: peak.tempDegC,
    peakAtMs: peak.timestamp,
  };
}

function decideFromPeak(peakTemp: number): "AC_ON" | "AC_OFF" {
  if (peakTemp > 25) {
    return "AC_ON"
  }
  else {
    return "AC_OFF"
  }
}