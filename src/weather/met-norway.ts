import type { Forecast } from "../advisory.js";
import fetch from "make-fetch-happen";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";

import { ForecastRequestError, MAX_ATTEMPTS, parseForecast, POINT_COOK_FORECAST_URL, REQUEST_TIMEOUT_SECONDS, TRANSIENT_STATUSES } from "./forecast-response.js";

export { ForecastRequestError, parseForecast } from "./forecast-response.js";

const TRANSIENT_NETWORK_CODES = new Set([
  "EAI_AGAIN", "ENOTFOUND", "ECONNRESET", "ECONNREFUSED", "ETIMEDOUT",
  "ESOCKETTIMEDOUT", "ECONNABORTED", "EPIPE",
]);

export async function fetchForecast(
  request: typeof fetch = fetch,
  wait: (ms: number) => Promise<unknown> = delay,
  usableFromCache: (forecast: Forecast) => boolean = () => true,
): Promise<Forecast> {
  const contact = process.env.MET_NO_CONTACT?.trim();
  if (!contact) throw new ForecastRequestError("MET_NO_CONTACT missing");

  const options = {
    headers: {
      "User-Agent": `VaxOnVaxOff/0.1 (${contact})`,
      Accept: "application/json",
    },
    cachePath: join(tmpdir(), "overnight-ac-advisor-weather"),
    timeout: REQUEST_TIMEOUT_SECONDS * 1_000,
    retry: 0,
  };

  let incompleteCache: Forecast | undefined;
  for (let attempt = 1; ; attempt++) {
    let retryable = false;
    let failure: ForecastRequestError;

    try {
      const response = await request(POINT_COOK_FORECAST_URL, {
        ...options,
        cache: incompleteCache ? "no-cache" : "default",
      });
      if (!response.ok) {
        failure = new ForecastRequestError(`HTTP ${response.status}`);
        // Respect a provider-requested wait, including throttling responses.
        retryable = TRANSIENT_STATUSES.has(response.status) && !response.headers.has("retry-after");
      } else if (response.headers.get("x-local-cache-status") === "stale") {
        failure = new ForecastRequestError("cache could not be revalidated");
        retryable = true;
      } else {
        const forecast = parseForecast(await response.json());
        if (!incompleteCache && attempt < MAX_ATTEMPTS && response.headers.get("x-local-cache-status") === "hit"
          && !usableFromCache(forecast)) {
          incompleteCache = forecast;
          continue;
        }
        return forecast;
      }
    } catch (error) {
      const { code, type } = (error ?? {}) as { code?: string; type?: string };
      retryable = TRANSIENT_NETWORK_CODES.has(code ?? "") || type === "request-timeout" || type === "body-timeout";
      failure = new ForecastRequestError(retryable ? "temporary network failure" : "invalid response or request failure");
    }

    if (!retryable || attempt === MAX_ATTEMPTS) {
      if (incompleteCache) return incompleteCache;
      throw failure;
    }
    await wait(attempt * 1_000);
  }
}
