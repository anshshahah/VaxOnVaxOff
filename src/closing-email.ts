import { evaluateForecast, type Forecast } from "./advisory.js";
import { formatEmail } from "./format-email.js";

export function emailForForecast(closingDate: string, forecast: Forecast, nowMs: number) {
  return formatEmail(evaluateForecast(closingDate, forecast, nowMs), closingDate);
}

export function emailForUnavailableForecast(closingDate: string) {
  return formatEmail({
    action: "MANUAL_CHECK",
    reason: "The outdoor forecast could not be retrieved or validated.",
  }, closingDate);
}
