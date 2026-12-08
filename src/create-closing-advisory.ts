import { evaluateForecast, type Forecast } from "./advisory.js";
import { emailForForecast, emailForUnavailableForecast } from "./closing-email.js";
import type { ClosingEmail } from "./format-email.js";
import { melbourneTime } from "./overnight-window.js";
import { fetchForecast, ForecastRequestError } from "./weather/met-norway.js";

type ForecastLoader = () => Promise<Forecast>;

export async function createClosingAdvisory(
  loadForecast?: ForecastLoader,
  nowMs?: number,
): Promise<ClosingEmail> {
  const closingDate = melbourneTime(nowMs ?? Date.now()).toISODate()!;

  let forecast: Forecast;
  try {
    forecast = loadForecast ? await loadForecast() : await fetchForecast(undefined, undefined, cached =>
      evaluateForecast(closingDate, cached, nowMs ?? Date.now()).action !== "MANUAL_CHECK",
    );
  } catch (error) {
    // Provider errors can contain request headers or URLs. Log only known safe codes.
    const code = error instanceof ForecastRequestError ? error.code : "unavailable";
    console.error("Weather forecast unavailable:", code);
    return emailForUnavailableForecast(closingDate);
  }

  return emailForForecast(closingDate, forecast, nowMs ?? Date.now());
}
