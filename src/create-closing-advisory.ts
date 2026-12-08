import { DateTime } from "luxon";
import { evaluateForecast, type Forecast } from "./advisory.js";
import { formatEmail, type ClosingEmail } from "./format-email.js";
import { MELBOURNE_ZONE } from "./overnight-window.js";
import { fetchForecast, ForecastRequestError } from "./weather/met-norway.js";

type ForecastLoader = () => Promise<Forecast>;

export async function createClosingAdvisory(
  loadForecast?: ForecastLoader,
  nowMs?: number,
): Promise<ClosingEmail> {
  const closingDate = DateTime.fromMillis(nowMs ?? Date.now(), {
    zone: MELBOURNE_ZONE,
  }).toISODate()!;

  let forecast: Forecast;
  try {
    forecast = loadForecast ? await loadForecast() : await fetchForecast(undefined, undefined, cached =>
      evaluateForecast(closingDate, cached, nowMs ?? Date.now()).action !== "MANUAL_CHECK",
    );
  } catch (error) {
    // Provider errors can contain request headers or URLs. Log only known safe codes.
    const code = error instanceof ForecastRequestError ? error.code : "unavailable";
    console.error("Weather forecast unavailable:", code);
    return formatEmail({
      action: "MANUAL_CHECK",
      reason: "The outdoor forecast could not be retrieved or validated.",
    }, closingDate);
  }

  const advisory = evaluateForecast(closingDate, forecast, nowMs ?? Date.now());
  return formatEmail(advisory, closingDate);
}
