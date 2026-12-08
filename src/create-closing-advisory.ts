import { DateTime } from "luxon";
import {
  evaluateForecast,
  type Advisory,
  type Forecast,
} from "./advisory";
import { formatEmail, type ClosingEmail } from "./format-email";
import { fetchForecast } from "./weather/met-norway";


type ForecastLoader = () => Promise<Forecast>;

export async function createClosingAdvisory(
  loadForecast: ForecastLoader = fetchForecast,
  nowMs: number = Date.now(),
): Promise<ClosingEmail> {
  const closingDate = DateTime.fromMillis(nowMs, {
    zone: "Australia/Melbourne",
  }).toFormat("yyyy-MM-dd");

  let forecast: Forecast;

  try {
    forecast = await loadForecast();
  } catch (error) {
    console.error("Could not load the forecast:", error);

    return formatEmail(
      {
        action: "MANUAL_CHECK",
        reason: "Weather forecast could not be retrieved or validated",
      },
      closingDate,
    );
  }

  const advisory: Advisory = evaluateForecast(closingDate, forecast, nowMs);

  return formatEmail(advisory, closingDate);
}